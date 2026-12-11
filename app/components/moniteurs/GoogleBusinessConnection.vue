<script setup lang="ts">
const route = useRoute()
const { data, pending, error: loadError, refresh } = await useFetch('/api/guides/business-profile')
const selection = ref('')
const saving = ref(false)
const disconnecting = ref(false)
const success = ref('')
const error = ref('')
const selectedLocation = computed(() => data.value?.locations.find(location => `${location.accountName}/${location.locationName}` === selection.value))
watch(data, value => { selection.value = value?.selected ? `${value.selected.accountName}/${value.selected.locationName}` : '' }, { immediate: true })
const oauthMessage = computed(() => ({
  connected: 'Compte Google connecté. Choisis maintenant la fiche à afficher sur ton profil.',
  refused: 'La connexion Google a été annulée. Tu peux la reprendre quand tu veux.',
  permissions: 'Autorise l’accès aux fiches établissement pour pouvoir afficher leurs derniers avis.',
  error: 'La connexion Google a échoué. Reprends-la depuis ce bouton.',
} as Record<string, string>)[String(route.query.business || '')] || '')
const save = async () => {
  if (!selectedLocation.value) return
  saving.value = true; error.value = ''; success.value = ''
  try {
    await $fetch('/api/guides/business-profile', { method: 'PUT', body: { accountName: selectedLocation.value.accountName, locationName: selectedLocation.value.locationName } })
    await refresh()
    success.value = 'La fiche est associée à ton profil. Ses derniers avis s’affichent automatiquement.'
  } catch (e: any) { error.value = e?.data?.message || 'Impossible d’associer cette fiche pour le moment.' }
  finally { saving.value = false }
}
const disconnect = async () => {
  disconnecting.value = true; error.value = ''; success.value = ''
  try { await $fetch('/api/guides/business-profile', { method: 'DELETE' }); await refresh(); success.value = 'La fiche établissement est déconnectée.' }
  catch (e: any) { error.value = e?.data?.message || 'Impossible de déconnecter la fiche pour le moment.' }
  finally { disconnecting.value = false }
}
</script>

<template>
  <section id="google-business" class="scroll-mt-28 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6" aria-labelledby="google-business-title" data-business-connection>
    <h2 id="google-business-title" class="text-xl font-semibold text-slate-900">Ta fiche établissement Google</h2>
    <p class="mt-2 text-sm leading-6 text-slate-600">Connecte le compte Google qui gère ta fiche pour afficher tes trois derniers avis, ta note et les liens vers ta fiche et l’ajout d’un avis sur ton profil public.</p>
    <p v-if="pending" class="mt-4 text-sm text-slate-600" role="status">Chargement de la connexion Google…</p>
    <template v-else>
      <p v-if="oauthMessage && !success" class="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">{{ oauthMessage }}</p>
      <div v-if="loadError" class="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">Impossible de charger la connexion. <button type="button" class="font-semibold underline" @click="refresh()">Réessayer</button></div>
      <p v-else-if="data && !data.configured" class="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">La connexion aux fiches Google doit être activée par l’équipe Brigade du Kiff.</p>
      <p v-if="data?.connectionError" class="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{{ data.connectionError }}</p>
      <p v-if="data?.selected" class="mt-4 text-sm font-semibold text-slate-900">Fiche associée : {{ data.selected.locationTitle }}</p>
      <div v-if="data?.connected && data.locations.length" class="mt-4">
        <label for="google-business-location" class="block text-sm font-semibold text-slate-700">Fiche à afficher sur ton profil</label>
        <select id="google-business-location" v-model="selection" :disabled="saving || disconnecting" class="mt-2 block w-full min-w-0 rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900">
          <option value="" disabled>Choisis ton établissement</option>
          <option v-for="location in data.locations" :key="`${location.accountName}/${location.locationName}`" :value="`${location.accountName}/${location.locationName}`">{{ location.title }} · {{ location.accountLabel }}</option>
        </select>
        <button type="button" :disabled="!selectedLocation || saving || disconnecting" class="mt-3 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50" @click="save">{{ saving ? 'Association…' : 'Associer cette fiche' }}</button>
      </div>
      <p v-else-if="data?.connected && !data.connectionError" class="mt-4 text-sm leading-6 text-slate-600">Aucune fiche accessible avec ce compte. Connecte le compte propriétaire ou gestionnaire de ta fiche Google, et vérifie que la fiche est validée.</p>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <a v-if="data?.configured" href="/api/guides/business-profile/connect" class="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500">{{ data.connected ? 'Reconnecter Google' : 'Connecter ma fiche Google' }}</a>
        <button v-if="data?.connected" type="button" :disabled="saving || disconnecting" class="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-50" @click="disconnect">{{ disconnecting ? 'Déconnexion…' : 'Déconnecter la fiche' }}</button>
        <button v-if="data?.connectionError" type="button" class="rounded text-sm font-semibold text-slate-700 underline" @click="refresh()">Réessayer</button>
      </div>
      <p v-if="success" class="mt-4 text-sm font-medium text-emerald-700" role="status">{{ success }}</p>
      <p v-if="error" class="mt-4 text-sm text-red-700" role="alert">{{ error }}</p>
    </template>
  </section>
</template>
