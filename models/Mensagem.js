const mongoose = require("mongoose");

const MensagemSchema = new mongoose.Schema(
    {
        role: { type: String, enum: ["user", "model"], required: true },
        text: { type: String, required: true },
        tokensGastos: { type: Number, default: 0 },
        tokensEntrada: { type: Number, default: 0 },
        tokensSaida: { type: Number, default: 0 },
        modelo: { type: String },
        origem: { type: String, enum: ["chat", "documento"], default: "chat" }
    },
    { timestamps: true }
);

MensagemSchema.index({ createdAt: 1 });

module.exports = mongoose.model("Mensagem", MensagemSchema);