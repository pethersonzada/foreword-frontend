package com.petherson.avc

import android.os.Build
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.petherson.avc.platform.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job

internal data class AppearanceChoice(val value:String,val change:(String)->Unit)
internal val LocalAppearance=staticCompositionLocalOf{AppearanceChoice("system") {}}

@Composable internal fun AppearanceSettings() {
    val choice=LocalAppearance.current
    SectionTitle("Tema do aplicativo")
    Text("Escolha como o estúdio aparece neste celular.",color=MaterialTheme.colorScheme.onSurfaceVariant)
    listOf("system" to "Seguir o Android","light" to "Claro","dark" to "Escuro").forEach { (id,label) ->
        Row(Modifier.fillMaxWidth().heightIn(min=56.dp).toggleable(choice.value==id,role=Role.RadioButton,onValueChange={choice.change(id)}),verticalAlignment=Alignment.CenterVertically){
            RadioButton(selected=choice.value==id,onClick=null);Spacer(Modifier.width(8.dp));Text(label)
        }
    }
    Text("A escolha é salva somente neste dispositivo.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
}

@Suppress("DEPRECATION")
@Composable internal fun AboutForeword() {
    val context = LocalContext.current
    val installed = remember(context) {
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
        "Versão ${info.versionName.orEmpty()} ($code)"
    }
    FilmMark()
    Text("Foreword",style=MaterialTheme.typography.titleLarge)
    Text("Estúdio audiovisual para Android")
    Text(installed,style=MaterialTheme.typography.bodySmall)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun UpdateSettingsScreen(canInstall: Boolean = true) {
    val ctx = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val client = remember(ctx) { NativeUpdateClient(ctx.applicationContext) }
    val scope = rememberCoroutineScope()
    val production = ctx.packageName == "com.petherson.avc"
    var preferencesExpanded by rememberSaveable { mutableStateOf(false) }
    var settings by remember { mutableStateOf<UpdateSettings?>(null) }
    var offer by remember { mutableStateOf<UpdateOffer?>(null) }
    var checkedCurrent by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    var runningJob by remember { mutableStateOf<Job?>(null) }
    var operation by remember { mutableStateOf("idle") }
    var downloading by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var paused by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    var message by remember { mutableStateOf<String?>(null) }
    fun action(block: suspend () -> Unit) {
        if (busy) return
        busy = true; message = null
        runningJob = scope.launch {
            try { block(); settings = client.settings() }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { message = "Atualização indisponível. Verifique a conexão, o canal e o espaço livre." }
            finally { busy = false; downloading = false; operation = "idle" }
        }
    }
    // Returning from permission/settings or the system installer must refresh
    // the actual PackageInstaller status. Poll only while a session is pending.
    LaunchedEffect(client, owner, settings?.pendingInstall) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            do {
                try {
                    val previous = settings
                    val current = client.settings()
                    settings = current
                    if (previous?.pendingInstall == true && !current.pendingInstall &&
                        previous.installedCode == current.installedCode && !busy) {
                        message = "A instalação foi encerrada. Você pode tentar novamente."
                    }
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) {
                    message = "Não foi possível ler as configurações de atualização."
                    break
                }
                if (settings?.pendingInstall == true) delay(1000)
            } while (settings?.pendingInstall == true)
        }
    }
    if (settings == null && message == null) {
        Text("Carregando configurações de atualização…", style = MaterialTheme.typography.bodyMedium)
        LinearProgressIndicator(Modifier.fillMaxWidth())
    }
    settings?.let { current ->
        Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=MaterialTheme.shapes.medium,modifier=Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Text(when { current.pendingInstall -> "Instalação pendente"; offer != null || current.availableVersion != null -> "Atualização disponível"; checkedCurrent -> "Seu Foreword está atualizado"; else -> "Verifique se há atualizações" },style=MaterialTheme.typography.titleMedium);Text("Versão instalada",style=MaterialTheme.typography.labelLarge);Text(current.installedName,style=MaterialTheme.typography.titleLarge)} }
        if (current.auto) Text("Verificação automática: " + if (current.frequency == "weekly") "semanal" else "diária",style=MaterialTheme.typography.bodySmall)
        current.availableVersion?.let { Text("Versão disponível: "+it,style=MaterialTheme.typography.bodySmall) }
        Text(if (current.lastSuccessfulCheck > 0L)
            "Última verificação bem-sucedida: " + java.text.DateFormat.getDateTimeInstance(
                java.text.DateFormat.SHORT, java.text.DateFormat.SHORT
            ).format(java.util.Date(current.lastSuccessfulCheck))
            else "Nenhuma verificação bem-sucedida registrada.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        PrimaryButton(enabled = production && !busy && !current.pendingInstall,onClick={ action {
            operation = "checking"; checkedCurrent = false; offer = null; ready=false; progress=0f
            offer = client.check()
            checkedCurrent = offer == null
            if(offer==null) message="Você já tem a versão mais recente deste canal."
        }},modifier=Modifier.fillMaxWidth()) { Text("Verificar atualizações") }
        HorizontalDivider()
        OutlinedButton(onClick = { preferencesExpanded = !preferencesExpanded }, modifier = Modifier.fillMaxWidth().testTag("updates-preferences")) {
            Text(if (preferencesExpanded) "Ocultar preferências de atualização" else "Preferências de atualização")
        }
        if (preferencesExpanded) {
        SectionTitle("Canal de atualização")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("experimental","stable").forEach { channel ->
                SelectionChip(selected = current.channel == channel, enabled = !busy && !current.pendingInstall,
                    onClick = { action { checkedCurrent = false; offer = null; ready = false; progress=0f; client.configure(channel,current.auto,current.wifi) } },
                    modifier = Modifier.heightIn(min = 48.dp),
                    label = { Text(if (channel == "stable") "Estável" else "Experimental") })
            }
        }
        Row(Modifier.fillMaxWidth().heightIn(min=48.dp).testTag("updates-auto").toggleable(current.auto, enabled = !busy && !current.pendingInstall, role=Role.Switch,
            onValueChange={ value -> action { checkedCurrent=false; client.configure(current.channel,value,current.wifi) } }),
            verticalAlignment = Alignment.CenterVertically) {
            Text("Verificar atualizações automaticamente",Modifier.weight(1f))
            Switch(current.auto,onCheckedChange=null,enabled=!busy && !current.pendingInstall)
        }
        Row(Modifier.fillMaxWidth().heightIn(min=48.dp).testTag("updates-wifi").toggleable(current.wifi, enabled = !busy && !current.pendingInstall, role=Role.Switch,
            onValueChange={ value -> action { checkedCurrent=false; offer=null; ready=false; paused=false; progress=0f; client.configure(current.channel,current.auto,value) } }),
            verticalAlignment = Alignment.CenterVertically) {
            Text("Baixar somente por Wi-Fi",Modifier.weight(1f))
            Switch(current.wifi,onCheckedChange=null,enabled=!busy && !current.pendingInstall)
        }
        Text("Frequência das verificações",style=MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("daily" to "Diária","weekly" to "Semanal").forEach { (frequency,label) ->
                SelectionChip(selected=current.frequency==frequency,enabled=current.auto && !busy && !current.pendingInstall,
                    onClick={ action { client.setFrequency(frequency) } },
                    modifier=Modifier.heightIn(min=48.dp),label={Text(label)})
            }
        }
        Text(if(current.channel=="stable")"Estável: versões aprovadas para uso regular. Uma versão anterior à instalada não será oferecida." else "Experimental: recebe versões de teste. Ao voltar ao canal estável, aguarde uma versão mais recente; o aplicativo não será rebaixado.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (!production) Text("O preview não consulta nem instala atualizações de produção.")
        offer?.let { item ->
            Text("Nova versão: ${item.versionName} (${item.versionCode})",style=MaterialTheme.typography.titleMedium)
            Text("Tamanho: " + android.text.format.Formatter.formatFileSize(ctx,item.size),style=MaterialTheme.typography.bodySmall)
            if (item.critical) Text("Atualização crítica. Instale quando puder interromper suas tarefas.",style=MaterialTheme.typography.labelLarge)
            Text("Novidades desta versão",style=MaterialTheme.typography.labelLarge)
            Text(item.changelog)
            if (downloading || ready || progress > 0f) {
                LinearProgressIndicator(progress={progress},modifier=Modifier.fillMaxWidth())
                Text(if (ready) "APK verificado" else if (progress >= 1f && downloading) "Verificando integridade…" else "${(progress * 100).toInt()}% baixado",style=MaterialTheme.typography.bodySmall)
            }
            SecondaryButton(enabled=!busy && !ready && !current.pendingInstall,onClick={action {
                paused = false; operation = "downloading"; downloading = true
                client.download { received,total ->
                    // State is updated on the Compose scope, not the IO thread.
                    scope.launch { progress = if(total>0) (received.toDouble()/total).toFloat().coerceIn(0f,1f) else 0f }
                };ready=true;message="APK verificado."
            }},modifier=Modifier.fillMaxWidth()){Text("Baixar / retomar")}
            if (paused && !downloading) Text("Download pausado. O arquivo parcial será reaproveitado.",style=MaterialTheme.typography.bodySmall)
            if (downloading) TextButton(onClick = { paused = true; runningJob?.cancel(); message = "Download pausado. Você pode retomá-lo." }) { Text("Pausar download") }
            if (ready) PrimaryButton(enabled=production && !busy && canInstall && !current.pendingInstall,
                onClick={action {
                    when(client.install(idle=canInstall)) {
                        InstallSubmission.PERMISSION_REQUIRED -> {
                            ctx.startActivity(client.installPermissionIntent())
                            message="Autorize a instalação e volte para confirmar."
                        }
                        InstallSubmission.SUBMITTED -> message="Confirme a atualização no Android."
                    }
                }},modifier=Modifier.fillMaxWidth()){Text("Instalar atualização")}
        }
        if(current.pendingInstall) {
            Text("Existe uma instalação pendente. Confirme pelo Android. Se o diálogo não abrir após retornar ao aplicativo, cancele e tente novamente.")
            TextButton(enabled = !busy,onClick={action {
                client.cancelInstallation()
                message="Instalação cancelada. O download verificado foi preservado."
            }}){Text("Cancelar instalação pendente")}
        }
        if(current.history.isNotBlank()) {
            var history by remember{mutableStateOf(false)}
            TextButton(onClick={history=!history}){Text(if(history)"Ocultar histórico" else "Histórico de atualizações")}
            if(history)Text(current.history,style=MaterialTheme.typography.bodySmall)
        }
    }
    if(busy) {
        CircularProgressIndicator()
        Text(when(operation) { "checking" -> "Consultando manifesto assinado…"; "downloading" -> "Baixando e verificando atualização…"; else -> "Processando atualização…" })
    }
    message?.let { Text(it) }
}
