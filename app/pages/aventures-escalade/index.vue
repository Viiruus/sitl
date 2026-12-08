<script setup lang="ts">
const route = useRoute()

await navigateTo(
  {
    path: '/sorties-escalade',
    query: route.query,
    hash: route.hash,
  },
  { redirectCode: 301 },
)
</script>
