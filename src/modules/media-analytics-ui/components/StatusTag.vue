<template>
  <a-tag :color="tone(value)">{{ term(value) }}</a-tag>
</template>
<script setup lang="ts">
import { term, tone } from '../format'
defineProps<{ value?: string }>()
</script>
