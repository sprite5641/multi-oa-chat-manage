<script setup lang="ts">
const auth = useAuthStore()

if (auth.isAuthenticated) {
  await navigateTo('/inbox')
} else {
  await navigateTo('/login')
}
</script>

<template>
  <div />
</template>
