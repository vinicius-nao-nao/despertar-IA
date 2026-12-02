const express = require("express");
const router = express.Router();

const autenticarToken = require("../middlewares/auth");
const apenasAdmin = require("../middlewares/apenasAdmin");
const Mensagem = require("../models/Mensagem");
const Usuario = require("../models/Usuario");
const Jogador = require("../models/Jogador");

const FUSO = process.env.ANALYTICS_TIMEZONE || "America/Sao_Paulo";
const DIA_MS = 24 * 60 * 60 * 1000;

// Chave "YYYY-MM-DD" de uma data no fuso configurado
function chaveDoDia(data) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit"
    }).format(data);
}

// Últimos 30 dias (do mais antigo ao de hoje), para preencher dias sem atividade com zero
function ultimos30Dias() {
    const agora = Date.now();
    const chaves = [];
    for (let i = 29; i >= 0; i--) chaves.push(chaveDoDia(new Date(agora - i * DIA_MS)));
    return chaves;
}

async function tokensAnalytics(req, res) {
    try {
        const chaves = ultimos30Dias();
        const limite = new Date(Date.now() - 31 * DIA_MS);

        // REQ-005: a soma acontece DENTRO do MongoDB ($group + $sum), sem find() + reduce
        const [totaisAgg, recentesAgg, totalUsuarios, totalJogadores] = await Promise.all([
            Mensagem.aggregate([
                {
                    $facet: {
                        totais: [
                            {
                                $group: {
                                    _id: null,
                                    mensagens: { $sum: 1 },
                                    respostasIA: { $sum: { $cond: [{ $eq: ["$role", "model"] }, 1, 0] } },
                                    tokens: { $sum: "$tokensGastos" },
                                    tokensEntrada: { $sum: "$tokensEntrada" },
                                    tokensSaida: { $sum: "$tokensSaida" },
                                    respostasComTokens: { $sum: { $cond: [{ $gt: ["$tokensGastos", 0] }, 1, 0] } }
                                }
                            }
                        ],
                        origem: [
                            {
                                $group: {
                                    _id: { $ifNull: ["$origem", "chat"] },
                                    tokens: { $sum: "$tokensGastos" }
                                }
                            }
                        ]
                    }
                }
            ]),
            Mensagem.aggregate([
                { $match: { createdAt: { $gte: limite } } },
                {
                    $addFields: {
                        dia: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: FUSO } },
                        hora: { $hour: { date: "$createdAt", timezone: FUSO } }
                    }
                },
                { $match: { dia: { $in: chaves } } },
                {
                    $facet: {
                        porDia: [
                            { $group: { _id: "$dia", tokens: { $sum: "$tokensGastos" }, mensagens: { $sum: 1 } } }
                        ],
                        porHora: [
                            { $group: { _id: "$hora", mensagens: { $sum: 1 } } }
                        ]
                    }
                }
            ]),
            Usuario.countDocuments(),
            Jogador.countDocuments()
        ]);

        const t = (totaisAgg[0] && totaisAgg[0].totais[0]) || {};
        const origemLista = (totaisAgg[0] && totaisAgg[0].origem) || [];
        const recentes = recentesAgg[0] || { porDia: [], porHora: [] };

        const tokens = t.tokens || 0;
        const respostasComTokens = t.respostasComTokens || 0;

        const porOrigem = { chat: { tokens: 0 }, documento: { tokens: 0 } };
        origemLista.forEach(o => {
            if (porOrigem[o._id]) porOrigem[o._id].tokens = o.tokens || 0;
        });

        // Série diária (30 dias, com zeros) + acumulado
        const mapaDias = new Map(recentes.porDia.map(d => [d._id, d]));
        // O acumulado parte do total gasto ANTES do período, para terminar igual ao total geral
        const tokensNoPeriodo = chaves.reduce((s, chave) => s + ((mapaDias.get(chave) || {}).tokens || 0), 0);
        let acumulado = Math.max(0, tokens - tokensNoPeriodo);
        const porDia = chaves.map(chave => {
            const d = mapaDias.get(chave);
            const tokensDia = d ? d.tokens : 0;
            acumulado += tokensDia;
            return { data: chave, tokens: tokensDia, mensagens: d ? d.mensagens : 0, acumulado };
        });

        // Série por hora do dia (0 a 23)
        const mapaHoras = new Map(recentes.porHora.map(h => [h._id, h.mensagens]));
        const porHora = Array.from({ length: 24 }, (_, hora) => ({ hora, mensagens: mapaHoras.get(hora) || 0 }));

        const pico = porHora.reduce((melhor, h) => (h.mensagens > melhor.mensagens ? h : melhor), { hora: 0, mensagens: 0 });

        const somar = (lista) => lista.reduce(
            (acc, d) => ({ tokens: acc.tokens + d.tokens, mensagens: acc.mensagens + d.mensagens }),
            { tokens: 0, mensagens: 0 }
        );

        res.json({
            sucesso: true,
            geradoEm: new Date().toISOString(),
            fusoHorario: FUSO,
            totais: {
                usuarios: totalUsuarios,
                jogadores: totalJogadores,
                mensagens: t.mensagens || 0,
                respostasIA: t.respostasIA || 0,
                tokens,
                tokensEntrada: t.tokensEntrada || 0,
                tokensSaida: t.tokensSaida || 0,
                respostasComTokens,
                mediaTokensPorResposta: respostasComTokens ? Math.round(tokens / respostasComTokens) : 0
            },
            porOrigem,
            periodos: {
                ultimos7Dias: somar(porDia.slice(-7)),
                ultimos30Dias: somar(porDia)
            },
            horarioDePico: pico.mensagens > 0 ? pico : null,
            porDia,
            porHora
        });
    } catch (erro) {
        console.error("❌ Erro em /api/analytics/tokens:", erro);
        res.status(500).json({ sucesso: false, erro: "Erro ao gerar analytics" });
    }
}

// REQ-006: proteção em camada dupla (autenticação + papel de admin)
router.get("/tokens", autenticarToken, apenasAdmin, tokensAnalytics);

module.exports = router;