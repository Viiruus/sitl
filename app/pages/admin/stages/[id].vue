<script setup lang="ts">const route = useRoute(); const id = Number(route.params.id)</script>
<template><AdminShell title="Modifier la sortie" eyebrow="Sorties & sessions"><AdminStageEditor mode="edit" :stage-id="id" /></AdminShell></template>

