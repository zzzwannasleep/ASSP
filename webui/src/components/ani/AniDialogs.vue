<script setup lang="ts">
import {nextTick, ref, watch} from 'vue'
import type {AniScreen} from '@/composables/useAniScreen'
import AniAddDialog from './AniAddDialog.vue'
import AniBatchDialog from './AniBatchDialog.vue'
import AniEditDialog from './AniEditDialog.vue'
import AniDeleteDialog from './AniDeleteDialog.vue'
import PlayListDialog from './PlayListDialog.vue'
import CoverDialog from './CoverDialog.vue'
import RateDialog from './RateDialog.vue'
import PreviewDialog from './PreviewDialog.vue'
import ImportAniDialog from './ImportAniDialog.vue'
import CollectionDialog from './CollectionDialog.vue'

/**
 * 十个弹窗的挂载点。各款界面各自只管「订阅怎么摆」，弹窗都长一样，
 * 挂一行 <AniDialogs :s="s"/> 就全有了。
 *
 * 所有弹窗均按需挂载，避免在订阅页首屏及空闲态预先挂载大型弹窗子树。
 */
const props = defineProps<{s: AniScreen}>()

/*
 * AniBatchDialog 内部通过非 immediate 的 watch([model, requests]) 启动队列，
 * 并在关闭时通过 watch(model) 刷新列表；因此采用「首次打开前懒挂载，
 * 挂载后下一拍再置 open」的方式，既保证首屏零开销，又完整保留其生命周期语义。
 */
const batchMounted = ref(false)
const batchOpen = ref(false)

watch(() => props.s.batchOpen.value, open => {
  if (open) {
    if (!batchMounted.value) {
      batchMounted.value = true
      void nextTick(() => {
        batchOpen.value = true
      })
    } else {
      batchOpen.value = true
    }
  } else {
    batchOpen.value = false
  }
}, {immediate: true})

function onBatchModel(v: boolean) {
  batchOpen.value = v
  props.s.batchOpen.value = v
}
</script>

<template>
  <AniAddDialog v-if="s.adding.value" v-model="s.adding.value" :s="s"/>
  <!-- 新增订阅的最后一步：所有入口排进这个队列，逐条过目再入库 -->
  <AniBatchDialog
      v-if="batchMounted"
      :model-value="batchOpen"
      :requests="s.batchQueue.value"
      @update:model-value="onBatchModel"
  />
  <AniEditDialog v-if="s.editing.value" :item="s.editing.value" @close="s.editing.value = null"/>
  <AniDeleteDialog v-if="s.deleting.value" :items="s.deleting.value"
                   @close="s.deleting.value = null; s.exitSelect()"/>
  <PlayListDialog v-if="s.playlistOf.value" :item="s.playlistOf.value" @close="s.playlistOf.value = null"/>
  <CoverDialog v-if="s.coverOf.value" :item="s.coverOf.value" @close="s.coverOf.value = null"/>
  <RateDialog v-if="s.ratingOf.value" :item="s.ratingOf.value" @close="s.ratingOf.value = null"/>
  <PreviewDialog v-if="s.previewOf.value" :item="s.previewOf.value" @close="s.previewOf.value = null"/>
  <ImportAniDialog v-if="s.importing.value" v-model="s.importing.value"/>
  <CollectionDialog v-if="s.collecting.value" v-model="s.collecting.value"/>
</template>
