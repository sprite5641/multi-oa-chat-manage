<template>
  <div class="flex h-full">
    <!-- Conversation list panel -->
    <div class="w-80 flex-shrink-0 border-r border-gray-200 bg-white">
      <div class="flex h-12 items-center border-b border-gray-200 px-4">
        <h2 class="text-sm font-semibold text-gray-900">Inbox</h2>
      </div>
      <div class="flex flex-col items-center justify-center h-full pb-12 text-gray-400">
        <Icon name="heroicons:inbox" class="h-10 w-10 mb-2" />
        <p class="text-sm">ConversationList จะแสดงที่นี่</p>
        <p class="text-xs">(Task #16)</p>
      </div>
    </div>

    <!-- Conversation detail -->
    <div class="flex flex-1 flex-col items-center justify-center text-gray-400">
      <Icon name="heroicons:chat-bubble-left-right" class="mx-auto h-12 w-12 mb-3" />
      <p class="text-sm font-medium">Conversation: {{ $route.params.id }}</p>
      <p class="text-xs mt-1">ConversationDetail + MessageComposer จะแสดงที่นี่ (Task #17)</p>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
</script>
