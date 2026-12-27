package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import java.io.File

inline fun <reified Cases> casesIn(path: String): Cases =
    apiJson.decodeFromString(File(System.getProperty("repository"), path).readText())
