package com.petherson.avc.contracts

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// Only reviewed codes leave the transport. Never display arbitrary upstream
// error bodies, even when the server returns a validation response.
object ProviderValidation {
    private val messages = mapOf(
        "enabled_requires_model" to "Selecione pelo menos um modelo ou desative o provedor.",
        "free_account_confirmation_required" to "Confirme o uso gratuito antes de ativar o provedor.",
        "trial_authorization_required" to "Informe a validade da autorização gratuita.",
        "trial_expiry_invalid" to "Informe uma validade futura de até 31 dias, com fuso horário.",
        "invalid_key" to "Confira a chave: ela não pode conter espaços.",
        "key_required" to "Informe uma chave para configurar este provedor.",
        "model_not_reviewed" to "Este modelo ainda não foi autorizado.",
        "paid_model_blocked" to "Modelos pagos não são permitidos.",
        "duplicate_model" to "Selecione modelos diferentes.",
        "provider_disabled" to "Este provedor não está disponível."
    )
    fun code(body: String): String? {
        if (body.length > 4096) return null
        val obj=runCatching { Json.parseToJsonElement(body) as? JsonObject }.getOrNull()
        val value=(obj?.get("detail") as? JsonPrimitive)?.takeIf { it.isString }?.content
        return value?.takeIf { it in messages }
    }
    fun message(code: String?): String? = code?.let { messages[it] }
}
