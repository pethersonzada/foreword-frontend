package com.petherson.avc.contracts

import org.junit.Assert.*
import org.junit.Test

class ProviderValidationTest {
    @Test fun onlyKnownCodesAreReturned() {
        assertEquals("enabled_requires_model", ProviderValidation.code("""{"detail":"enabled_requires_model"}"""))
        assertNotNull(ProviderValidation.message("enabled_requires_model"))
        assertNull(ProviderValidation.code("""{"detail":"private-key-like-text"}"""))
        assertNull(ProviderValidation.code("""{"detail":[{"msg":"private input"}]}"""))
        assertNull(ProviderValidation.code("x".repeat(4097)))
        assertNull(ProviderValidation.code("invalid"))
    }
}
