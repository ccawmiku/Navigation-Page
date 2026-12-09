<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { CirclePlus, WandSparkles, Plus, LogOut, Download, Upload, LoaderCircle, Layers, ChevronDown, Minus, RotateCw, Cloud, Pencil, ChevronRight } from '@lucide/vue'
import { GridItem, GridLayout } from 'grid-layout-plus'
import Draggable from 'vuedraggable'
import { emptyDashboard, validateDashboard, websiteUrl, withQuotaSection } from '../shared/dashboard'
import type { Dashboard, DashboardSection, Site, WebsiteSection } from '../shared/dashboard'
import SiteIcon from './SiteIcon.vue'
import DialogShell from './DialogShell.vue'
import { homepageLayout, dashboardGrid } from './layout'
import CloudflareQuota from './CloudflareQuota.vue'
import QuotaDetails from './QuotaDetails.vue'
import type { AccountUsage } from '../shared/account-usage'
const IconPicker = defineAsyncComponent(() => import('./IconPicker.vue'))
const dashboard = ref<Dashboard>(emptyDashboard()); const revision = ref(0)
const authenticated = ref(false); const loading = ref(true); const bootError = ref(''); const busy = ref(false)
const editing = ref(false); let snapshot = ''
const accountOpen = ref(false); const sectionMenuOpen = ref(false); const modal = ref<'site' | 'sites' | 'tiles' | 'quota' | null>(null)
const returnToSites = ref(false)
const notice = ref(''); let noticeTimer: ReturnType<typeof setTimeout> | undefined
const modalError = ref(''); const autoBusy = ref(false); const form = ref<Site>(newSite()); const originalId = ref('')
const width = ref(window.innerWidth); const layout = computed(() => homepageLayout(width.value))
const scrollview = ref<HTMLElement>()
const websiteSection = computed(() => dashboard.value.sections.find((section): section is WebsiteSection => section.type === 'websites')!)
const cloudflareSection = computed(() => dashboard.value.sections.find(section => section.type === 'cloudflare'))
const grid = computed(() => dashboardGrid(dashboard.value.sections, width.value, editing.value))
const sections = computed(() => grid.value.items)
const usage = ref<AccountUsage | null>(null), usageBusy = ref(false), usageError = ref('')
let usageController: AbortController | undefined
async function refreshUsage(force = false) {
  if (!authenticated.value || usageBusy.value) return
  if (!force && usage.value?.fetchedAt && Date.now() < Math.min(usage.value.fetchedAt + 300000, usage.value.resetAt)) return
  const controller = new AbortController(); usageController = controller
  usageBusy.value = true; usageError.value = ''
  try {
    const result = await api<AccountUsage>('/api/account-usage' + (force ? '?refresh=1' : ''), { signal: controller.signal })
    if (!controller.signal.aborted && authenticated.value) usage.value = result
  } catch (error) { if (!controller.signal.aborted) usageError.value = (error as Error).message }
  finally { if (usageController === controller) { usageBusy.value = false; usageController = undefined } }
}
function openUsage() { if (!editing.value) { modal.value = 'quota'; void refreshUsage() } }
watch([authenticated, () => cloudflareSection.value?.hidden], ([signedIn, hidden]) => {
  if (signedIn && !hidden) void refreshUsage()
  else { usageController?.abort(); usageController = undefined; usageBusy.value = false; usage.value = null; usageError.value = '' }
})
const upload = ref<HTMLInputElement>(); const account = ref<HTMLElement>()
function newSite(): Site { return { id: crypto.randomUUID(), name: '', url: '', icon: { type: 'auto', value: '' } } }
function flash(message: string) { notice.value = message; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => notice.value = '', 5000) }
async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } })
  const data = await response.json() as T & { error?: string }
  if (!response.ok) {
    if (response.status === 401 && url !== '/api/login') { authenticated.value = false; bootError.value = 'Access 登录已失效，请刷新页面'; editing.value = false; modal.value = null; dashboard.value = emptyDashboard() }
    throw new Error(data.error || '请求失败，请重试')
  }
  return data
}
async function loadDashboard() {
  const result = await api<{ dashboard: Dashboard; revision: number }>('/api/dashboard')
  dashboard.value = withQuotaSection(validateDashboard(result.dashboard)); revision.value = result.revision
}
async function boot() {
  loading.value = true; bootError.value = ''
  try { const result = await api<{ authenticated: boolean }>('/api/bootstrap'); authenticated.value = result.authenticated; if (result.authenticated) await loadDashboard(); else bootError.value = 'Access 登录已失效，请刷新页面' }
  catch (error) { bootError.value = (error as Error).message }
  finally { loading.value = false }
}
async function save() {
  const result = await api<{ revision: number }>('/api/dashboard', { method: 'PUT', body: JSON.stringify({ dashboard: validateDashboard(dashboard.value), revision: revision.value }) })
  revision.value = result.revision
}
function customize() { snapshot = JSON.stringify(dashboard.value); editing.value = true; accountOpen.value = false; sectionMenuOpen.value = false }
async function finish() {
  busy.value = true
    try { await save(); editing.value = false; sectionMenuOpen.value = false; snapshot = ''; flash('已保存') } catch (error) { flash((error as Error).message) } finally { busy.value = false }
}
function cancel() { dashboard.value = JSON.parse(snapshot); editing.value = false; sectionMenuOpen.value = false; snapshot = '' }
function hideSection(section: DashboardSection) { section.hidden = true; sectionMenuOpen.value = false }
function restoreSection(section: DashboardSection) { section.hidden = false; modal.value = null }
function openTiles() { sectionMenuOpen.value = false; modal.value = 'tiles' }
function openSites() { accountOpen.value = false; modal.value = 'sites' }
function openSite(site?: Site, fromList = false) { if (busy.value) return; metadataGeneration++; returnToSites.value = fromList; originalId.value = site?.id || ''; form.value = site ? JSON.parse(JSON.stringify(site)) : newSite(); modalError.value = ''; autoBusy.value = false; accountOpen.value = false; modal.value = 'site' }
let metadataGeneration = 0
async function getMetadata() {
  const generation = ++metadataGeneration; const before = form.value.name; const beforeIcon = form.value.icon.value
  try {
    const url = websiteUrl(form.value.url); autoBusy.value = true
    const result = await api<{ name: string; icon: string; local?: boolean }>('/api/metadata', { method: 'POST', body: JSON.stringify({ url }) })
    if (generation !== metadataGeneration || modal.value !== 'site' || websiteUrl(form.value.url) !== url) return
    if (!before.trim() && !form.value.name.trim()) form.value.name = result.name
    if (form.value.icon.type === 'auto' && form.value.icon.value === beforeIcon) form.value.icon.value = result.icon
  } catch (error) { if (generation === metadataGeneration) modalError.value = (error as Error).message }
  finally { if (generation === metadataGeneration) autoBusy.value = false }
}
function closeModal() { if (busy.value) return; metadataGeneration++; modal.value = modal.value === 'site' && returnToSites.value ? 'sites' : null; autoBusy.value = false }
function setIconType(type: Site['icon']['type']) {
  if (form.value.icon.type === type || busy.value) return
  metadataGeneration++; autoBusy.value = false
  form.value.icon = { type, value: type === 'lucide' ? 'Globe' : '', color: form.value.icon.color || '#007aff' }
  if (type === 'auto' && form.value.url) void getMetadata()
}
async function submitSite() {
  busy.value = true; modalError.value = ''; const before = JSON.stringify(dashboard.value)
  try {
    const site: Site = JSON.parse(JSON.stringify(form.value)); site.name = site.name.trim(); site.url = websiteUrl(site.url)
    if (!site.name) site.name = new URL(site.url).host
    const list = websiteSection.value.sites; const index = list.findIndex(value => value.id === originalId.value)
    if (index < 0) list.push(site); else list[index] = site
    websiteSection.value.hidden = false
    validateDashboard(dashboard.value); if (!editing.value) await save()
    metadataGeneration++; modal.value = returnToSites.value ? 'sites' : null
    flash(editing.value ? '已应用，点击顶部“完成”保存' : '已保存')
  } catch (error) { dashboard.value = JSON.parse(before); modalError.value = (error as Error).message }
  finally { busy.value = false }
}
async function removeSite() {
  if (!window.confirm('删除这个网站？')) return
  busy.value = true; const before = JSON.stringify(dashboard.value)
  try { websiteSection.value.sites = websiteSection.value.sites.filter(site => site.id !== originalId.value); if (!editing.value) await save(); modal.value = returnToSites.value ? 'sites' : null }
  catch (error) { dashboard.value = JSON.parse(before); modalError.value = (error as Error).message }
  finally { busy.value = false }
}
function logout() { window.location.assign('/cdn-cgi/access/logout') }
function exportConfig() {
  const href = URL.createObjectURL(new Blob([JSON.stringify(dashboard.value, null, 2)], { type: 'application/json' })); const anchor = document.createElement('a'); anchor.href = href; anchor.download = 'home-nav.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(href), 1000); accountOpen.value = false
}
async function importConfig(event: Event) {
  const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ''; if (!file) return
  accountOpen.value = false
  if (file.size > 1500000) return flash('文件过大')
  try {
    const imported = withQuotaSection(validateDashboard(JSON.parse(await file.text())))
    if (!window.confirm('用导入的配置替换当前网站？')) return
    const before = dashboard.value; dashboard.value = imported
    try { await save(); flash('已导入') } catch (error) { dashboard.value = before; throw error }
  } catch (error) { flash((error as Error).message) }
}
function siteClick(event: MouseEvent, site: Site) { if (editing.value) { event.preventDefault(); openSite(site) } }
function moveSite(section: WebsiteSection, index: number, direction: number) { const target = index + direction; if (target < 0 || target >= section.sites.length) return; const [site] = section.sites.splice(index, 1); section.sites.splice(target, 0, site!) }
function windowResize() { width.value = window.innerWidth }
function outside(event: MouseEvent) { if (account.value && !account.value.contains(event.target as Node)) accountOpen.value = false; if (event.target instanceof Element && !event.target.closest('.section-options')) sectionMenuOpen.value = false }
function escapeEdit(event: KeyboardEvent) { if (event.key === 'Escape' && !event.defaultPrevented && !modal.value && editing.value && !busy.value) { if (sectionMenuOpen.value) sectionMenuOpen.value = false; else cancel() } }
function refreshVisible() { if (!document.hidden && authenticated.value && !editing.value && !modal.value && !busy.value) void loadDashboard().then(() => refreshUsage()).catch(error => flash(error.message)) }
function beforeUnload(event: BeforeUnloadEvent) { if (editing.value) event.preventDefault() }
onMounted(() => { void boot(); window.addEventListener('resize', windowResize); document.addEventListener('click', outside); document.addEventListener('visibilitychange', refreshVisible); window.addEventListener('beforeunload', beforeUnload); window.addEventListener('keydown', escapeEdit) })
onUnmounted(() => { usageController?.abort(); clearTimeout(noticeTimer); window.removeEventListener('resize', windowResize); document.removeEventListener('click', outside); document.removeEventListener('visibilitychange', refreshVisible); window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('keydown', escapeEdit) })
</script>

<template>
  <div class="homepage-viewport" :class="{ customizing: editing }">
  <div class="welcome-page-gradient-background" aria-hidden="true" />
  <div class="homepage-gradient-background red homepage-gradient-background-fade-in" aria-hidden="true" />
  <div ref="scrollview" class="homepage-scrollview scrollable" :class="{ 'modal-open': modal }">
  <div class="homepage-content">
  <header v-if="!editing" class="toolbar cloudos-toolbar homepage overlay">
    <a class="brand" href="/" aria-label="首页导航">首页导航</a>
    <div v-if="authenticated" class="toolbar-actions">
      <button class="icon-button" aria-label="添加网站" title="添加网站" :disabled="busy" @click="openSite()"><CirclePlus :size="22" :stroke-width="1.8" /></button>
      <div ref="account" class="account">
        <button class="avatar-button" aria-label="账户设置" :aria-expanded="accountOpen" aria-haspopup="menu" @click="accountOpen = !accountOpen"><img src="/avatar.png" alt="头像" /></button>
        <div v-if="accountOpen" class="account-menu" role="menu">
          <button role="menuitem" @click="openSites"><Pencil :size="17" />编辑网站</button>
          <button role="menuitem" @click="exportConfig"><Download :size="17" />导出配置</button>
          <button role="menuitem" :disabled="editing" @click="upload?.click()"><Upload :size="17" />导入配置</button>
          <hr /><button role="menuitem" @click="logout"><LogOut :size="17" />退出登录</button>
        </div>
      </div>
    </div>
    <img v-else class="login-avatar" src="/avatar.png" alt="头像" />
  </header>

  <div v-if="editing" class="toolbar-spacer" aria-hidden="true" />
  <div v-if="authenticated" class="dashboard-customization-header" :class="{ visible: editing }" :aria-hidden="!editing" :inert="!editing || undefined">
    <div class="header-container-background"><div class="header-container">
      <div class="header-start-view"><button class="edit-done" :disabled="busy" @click="finish">{{ busy ? '保存中…' : '完成' }}</button></div>
      <div class="header-end-view"><button class="add-tile" :disabled="busy" @click="openTiles">添加拼贴<CirclePlus :size="22" /></button></div>
    </div></div>
  </div>

  <main v-if="loading || bootError" class="center-state"><LoaderCircle v-if="loading" class="spin" :size="28" /><div v-else class="error-state"><p>{{ bootError }}</p><button class="pill" @click="boot"><RotateCw :size="17" />重试</button></div></main>
  <main v-else class="home-page" :class="{ editing }">
    <div class="application-content">
    <div class="tile-grid" :class="[layout.mode, { customizing: editing }]">
      <GridLayout class="dashboard-grid" :style="{ width: grid.width + 'px' }" :layout="sections" :col-num="grid.columns" :row-height="1" :margin="[0, 0]" :is-draggable="false" :is-resizable="false" :use-css-transforms="true">
        <GridItem class="dashboard-grid-item" v-for="section in sections" :key="section.i" :i="section.i" :x="section.x" :y="section.y" :w="section.w" :h="section.h">
          <div class="tile-grid-tile-content cell" :class="layout.large ? 'large' : 'small'">
          <div class="tile-container">
          <section v-if="section.section.type === 'websites'" class="app-library" :class="{ large: layout.large, 'edit-mode': editing }" aria-label="网站">
            <button v-if="editing" class="remove-section" aria-label="移除网站拼贴" title="移除网站拼贴" :disabled="busy" @click="hideSection(websiteSection)"><Minus :size="18" /></button>
            <header class="header section-header"><template v-if="editing"><div class="title section-title"><Layers :size="20" :stroke-width="1.8" /><span>网站</span></div><div class="section-options"><button class="section-menu-button" aria-label="网站拼贴选项" :aria-expanded="sectionMenuOpen" aria-haspopup="menu" @click="sectionMenuOpen = !sectionMenuOpen"><ChevronDown :size="20" /></button><div v-if="sectionMenuOpen" class="section-menu account-menu" role="menu"><button role="menuitem" @click="sectionMenuOpen = false; openSite()"><Plus :size="17" />添加网站</button><button role="menuitem" @click="cancel"><RotateCw :size="17" />取消本次修改</button></div></div></template></header>
            <Draggable v-model="websiteSection.sites" class="app-icon-container" item-key="id" :disabled="!editing || busy" :animation="180" :delay="140" :delay-on-touch-only="true" :touch-start-threshold="5" filter=".shortcut-edit" :prevent-on-filter="false" ghost-class="drag-ghost" chosen-class="drag-chosen" :fallback-tolerance="5">
              <template #item="{ element: site, index: siteIndex }">
                <div class="site-shortcut">
                <a class="app-icon-link" :href="site.url" target="_blank" rel="noopener noreferrer" :title="site.name" :aria-label="editing ? '编辑 ' + site.name : site.name" @click="siteClick($event, site)" @contextmenu.prevent="openSite(site)" @keydown.alt.left.prevent="editing && moveSite(websiteSection, siteIndex, -1)" @keydown.alt.right.prevent="editing && moveSite(websiteSection, siteIndex, 1)">
                  <SiteIcon :icon="site.icon" /><div class="app-displayname">{{ site.name }}</div>
                </a>
                <button v-if="editing" type="button" class="shortcut-edit" :aria-label="'修改 ' + site.name" :title="'编辑 ' + site.name" :disabled="busy" @click.stop="openSite(site)"><Pencil :size="12" :stroke-width="2" /></button>
                </div>
              </template>
              <template #footer><button v-if="!websiteSection.sites.length" class="empty-add" aria-label="添加网站" @click="openSite()"><Plus :size="32" :stroke-width="1.5" /></button></template>
            </Draggable>
          </section>
          <CloudflareQuota v-else :usage="usage" :busy="usageBusy" :error="usageError" :editing="editing" @refresh="refreshUsage(true)" @open="openUsage" @hide="hideSection(section.section)" />
          </div>
          </div>
        </GridItem>
      </GridLayout>
    </div>
    </div>
    <button v-if="!editing" class="block customize-dashboard-button" :disabled="busy" @click="customize"><WandSparkles :size="17" :stroke-width="1.7" />自定义</button>
  </main>
  </div>
  </div>
  </div>

  <div v-if="notice" class="toast" role="status">{{ notice }}</div>
  <input ref="upload" type="file" accept="application/json,.json" hidden @change="importConfig" />

  <DialogShell v-if="modal === 'tiles'" title="添加拼贴" @close="closeModal"><div class="tile-picker"><button v-for="section in dashboard.sections" :key="section.id" class="tile-picker-choice" :disabled="!section.hidden" @click="restoreSection(section)"><component :is="section.type === 'websites' ? Layers : Cloud" :size="28" /><span>{{ section.type === 'websites' ? '网站' : 'Cloudflare 额度' }}</span><span class="tile-picker-status">{{ section.hidden ? '添加' : '已添加' }}</span></button></div></DialogShell>
  <DialogShell v-if="modal === 'quota'" title="Cloudflare 额度" @close="closeModal"><QuotaDetails :usage="usage" :busy="usageBusy" :error="usageError" @refresh="refreshUsage(true)" /></DialogShell>

  <DialogShell v-if="modal === 'sites'" title="编辑网站" @close="closeModal"><div class="site-manager"><button v-for="site in websiteSection.sites" :key="site.id" type="button" class="site-manager-row" :aria-label="'编辑 ' + site.name" @click="openSite(site, true)"><SiteIcon :icon="site.icon" /><span class="site-manager-text"><strong>{{ site.name }}</strong><span>{{ site.url }}</span></span><ChevronRight :size="17" /></button><button type="button" class="site-manager-add" @click="openSite(undefined, true)"><Plus :size="18" />添加网站</button></div></DialogShell>

  <DialogShell v-if="modal === 'site'" :title="originalId ? '编辑网站' : '添加网站'" :busy="busy" @close="closeModal">
    <form class="site-form" @submit.prevent="submitSite">
      <div class="site-preview"><SiteIcon :icon="form.icon" /></div>
      <label>网址<div class="url-field"><input v-model="form.url" type="url" placeholder="https://" required maxlength="2048" :disabled="busy" @change="!originalId && getMetadata()" /><button type="button" class="icon-button" aria-label="获取网站图标并补全空白名称" title="获取网站图标并补全空白名称" :disabled="busy || autoBusy || !form.url" @click="getMetadata"><RotateCw :size="17" :class="{ spin: autoBusy }" /></button></div></label>
      <label>名称<input v-model="form.name" placeholder="网站名称" maxlength="80" :disabled="busy" /></label>
      <div class="segmented"><button type="button" :class="{ active: form.icon.type === 'auto' }" :disabled="busy" @click="setIconType('auto')">网站图标</button><button type="button" :class="{ active: form.icon.type === 'lucide' }" :disabled="busy" @click="setIconType('lucide')">Lucide 图标</button></div>
      <label v-if="form.icon.type === 'auto'">图标地址<input v-model="form.icon.value" type="url" placeholder="https://example.com/favicon.ico" maxlength="130000" :disabled="busy" /></label>
      <template v-if="form.icon.type === 'lucide'"><div class="color-options"><button v-for="color in ['#007aff', '#34a853', '#ff9500', '#af52de', '#ff3b30', '#242426']" :key="color" type="button" :style="{ background: color }" :class="{ selected: form.icon.color === color }" :aria-label="color" :aria-pressed="form.icon.color === color" @click="form.icon.color = color" /><input v-model="form.icon.color" type="color" aria-label="自定义颜色" /></div><IconPicker :selected="form.icon.value" @select="form.icon.value = $event" /></template>
      <p v-if="modalError" class="form-error" role="alert">{{ modalError }}</p>
      <footer class="dialog-footer"><button v-if="originalId" class="text-button danger" type="button" :disabled="busy" @click="removeSite">删除网站</button><button class="primary-button" type="submit" :disabled="busy || autoBusy">{{ busy ? '保存中…' : editing ? '应用修改' : '保存' }}</button></footer>
    </form>
  </DialogShell>
</template>
