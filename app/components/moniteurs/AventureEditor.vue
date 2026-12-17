<script setup lang="ts">
import {
  GUIDE_UPLOAD_ALLOWED_MIME,
  GUIDE_UPLOAD_PRESETS,
  isManagedGuideImageUrl,
} from '~~/shared/constants/guide-image-upload'
import { formatDurationDays, isHalfDayStep } from '~~/shared/utils/aventure-schedule'
import { bundleFormats, bundleFormat, formatBundleSummary, type BundleFormat } from '~~/shared/utils/outing-bundle'
import { outingSeasonSchema } from '~~/shared/utils/outing-season'
import BrigadeImagePicker from './BrigadeImagePicker.vue'
import BrigadeImageShareDialog from './BrigadeImageShareDialog.vue'
import type { BrigadeBankImage, BrigadeImageToShare } from '~~/shared/utils/brigade-image-bank'

type StoredImageVariant = {
  url: string
  width: number
  size?: number
}

type AdventureData = {
  slug: string
  estPublie: boolean
  titre: string
  discipline: 'FALAISE' | 'GRANDE_VOIE' | 'BLOC' | 'TRAD' | 'VIA_FERRATA'
  lieuLabel: string
  latitude: number | null
  longitude: number | null
  offreType?: 'SORTIE' | 'FORFAIT'
  onDemandEnabled?: boolean
  formatSeance?: BundleFormat | null
  forfaitDebut?: string | null
  forfaitFin?: string | null
  nombreSeances?: number | null
  periodeJours?: number | null
  onDemandFrom?: string | null
  onDemandUntil?: string | null
  prixParPersonne: number
  jours: number
  placesMin: number
  placesMax: number
  sousTitre: string
  transportLabel: string
  niveauMinimum: string
  descriptionCourte: string
  descriptionLongue: string
  ageMin: number | null
  ageMax: number | null
  autonomieMini: string
  coverImageUrl: string
  coverImageVariants?: StoredImageVariant[] | null
  equipementRequis: string[]
  equipementFourni: string[]
  hebergementDetails: string
  inclus: string
  nonInclus: string
  objectifs: string
  prerequis: string[]
  repasLabel: string
  images: {
    url: string
    alt?: string | null
    position?: number | null
    variants?: StoredImageVariant[] | null
  }[]
  programmeJours: {
    id?: number | null
    ordre?: number | null
    titre: string
    description?: string | null
    lieuLabel?: string | null
  }[]
  sessions?: {
    id?: number | null
    dateDebut?: string | null
    dateFin?: string | null
  }[]
}

const props = defineProps<{
  mode: 'create' | 'edit'
  initialData?: AdventureData | null
}>()

const emit = defineEmits<{
  (e: 'created', slug: string): void
}>()

const generatingSlug = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140)

const createList = (list?: string[] | null, atLeastOne = false) => {
  if (list && list.length) {
    return [...list]
  }
  return atLeastOne ? [''] : ['']
}

const createTextList = (value?: string | null) => {
  if (!value) return ['']
  const items = value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((item) => item.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean)
  return items.length ? items : ['']
}

const createProgrammeList = (
  list?: { titre?: string | null; description?: string | null; lieuLabel?: string | null }[] | null,
) => {
  if (list && list.length) {
    return list.map((jour) => ({
      titre: jour?.titre || '',
      description: jour?.description || '',
      lieuLabel: jour?.lieuLabel || '',
    }))
  }
  return [{ titre: '', description: '', lieuLabel: '' }]
}

const form = reactive({
  titre: '',
  offreType: 'SORTIE',
  onDemandEnabled: true,
  formatSeance: 'JOURNEE',
  forfaitDebut: '',
  forfaitFin: '',
  nombreSeances: '',
  periodeJours: '',
  onDemandFrom: '',
  onDemandUntil: '',
  discipline: 'FALAISE',
  lieuLabel: '',
  latitude: '',
  longitude: '',
  prixParPersonne: '',
  jours: '',
  placesMin: 1,
  placesMax: '',
  sousTitre: '',
  transportLabel: '',
  niveauMinimum: '',
  descriptionCourte: '',
  descriptionLongue: '',
  ageMin: '',
  ageMax: '',
  autonomieMini: '',
  coverImageUrl: '',
  equipementRequis: [''],
  equipementFourni: [''],
  hebergementDetails: '',
  inclus: '',
  nonInclus: '',
  objectifs: [''],
  prerequis: [''],
  repasLabel: '',
  programmeJours: [{ titre: '', description: '', lieuLabel: '' }],
})

const currentSlug = ref(props.initialData?.slug || '')
const seasonal = ref(false)
const isPublished = ref(props.initialData?.estPublie ?? false)
const saving = ref(false)
const publishing = ref(false)
const successMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const uploadingCover = ref(false)
const coverUploadError = ref<string | null>(null)
const isClient = ref(false)
const coverImageVariants = ref<StoredImageVariant[]>([])
const galleryImages = reactive<{ url: string; alt: string; variants: StoredImageVariant[] }[]>([
  { url: '', alt: '', variants: [] },
])
const galleryUploadStates = reactive<Record<number, { loading: boolean; error: string | null }>>({})
const { uploadGuideImage } = useGuideImageUpload()

const imageBankTarget = ref<'cover' | (typeof galleryImages)[number] | null>(null)
const imagesToShare = ref<BrigadeImageToShare[]>([])
const galleryUploading = computed(() => Object.values(galleryUploadStates).some(state => state.loading))
const selectBrigadeImage = (image: BrigadeBankImage) => {
  if (imageBankTarget.value === 'cover') {
    form.coverImageUrl = image.url
    coverImageVariants.value = normalizeVariants(image.variants)
    coverUploadError.value = null
  } else if (imageBankTarget.value && galleryImages.includes(imageBankTarget.value)) {
    imageBankTarget.value.url = image.url
    imageBankTarget.value.alt = image.alt
    imageBankTarget.value.variants = normalizeVariants(image.variants)
    const index = galleryImages.indexOf(imageBankTarget.value)
    if (galleryUploadStates[index]) galleryUploadStates[index].error = null
  }
  imageBankTarget.value = null
  successMessage.value = 'Image de la Brigade ajoutée à ta sortie.'
}
const imageShared = (folder: string) => {
  imagesToShare.value.shift()
  successMessage.value = `Image partagée avec la Brigade dans le dossier « ${folder} ».`
}

onMounted(() => {
  isClient.value = true
})

const validateUploadFile = (file: File, kind: 'cover' | 'gallery') => {
  if (!GUIDE_UPLOAD_ALLOWED_MIME.includes(file.type as (typeof GUIDE_UPLOAD_ALLOWED_MIME)[number])) {
    return 'Format non supporté. Utilise JPG, PNG ou WebP.'
  }
  if (file.size > GUIDE_UPLOAD_PRESETS[kind].maxUploadBytes) {
    return 'Image trop lourde. Limite: 4,5 Mo.'
  }
  return null
}

const normalizeVariants = (variants?: any[] | null): StoredImageVariant[] => {
  if (!Array.isArray(variants)) return []
  return variants
    .map((variant: any) => ({
      url: typeof variant?.url === 'string' ? variant.url.trim() : '',
      width: Number(variant?.width),
      size: Number.isFinite(Number(variant?.size)) ? Number(variant?.size) : undefined,
    }))
    .filter((variant) => isManagedGuideImageUrl(variant.url) && Number.isFinite(variant.width) && variant.width > 0)
    .sort((a, b) => a.width - b.width)
}

const isStoredUploadPath = (value?: string | null) => {
  return isManagedGuideImageUrl(value)
}

const isInlineOrBlobImageUrl = (value?: string | null) => {
  if (typeof value !== 'string') return false
  const trimmed = value.trim().toLowerCase()
  return trimmed.startsWith('data:') || trimmed.startsWith('blob:')
}

const slugPreview = computed(() => currentSlug.value || generatingSlug(form.titre))
const hasLegacyInlineCover = computed(() => isInlineOrBlobImageUrl(form.coverImageUrl))
const inlineGalleryImageCount = computed(() => galleryImages.filter((image) => isInlineOrBlobImageUrl(image.url)).length)
const hasLegacyInlineGallery = computed(() => inlineGalleryImageCount.value > 0)
const hasLegacyInlineMedia = computed(() => hasLegacyInlineCover.value || hasLegacyInlineGallery.value)
const latitudeValue = computed(() => parseNumberField(form.latitude))
const longitudeValue = computed(() => parseNumberField(form.longitude))
const hasCoordinates = computed(() => latitudeValue.value != null && longitudeValue.value != null)
const googleMapsEditorLink = computed(() => {
  if (hasCoordinates.value) {
    return `https://www.google.com/maps/search/?api=1&query=${latitudeValue.value},${longitudeValue.value}`
  }
  if (form.lieuLabel.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(form.lieuLabel.trim())}`
  }
  return null
})
const legacyBundle = computed(() => props.initialData?.offreType === 'FORFAIT' && !form.formatSeance && !form.forfaitDebut && !form.forfaitFin)
watch(() => [form.offreType, form.formatSeance], () => {
  const format = bundleFormat(form.formatSeance)
  if (form.offreType === 'FORFAIT' && format) form.jours = String(format.days)
})
const bundleSummary = computed(() => formatBundleSummary({ ...form, nombreSeances: Number(form.nombreSeances), periodeJours: Number(form.periodeJours), jours: Number(form.jours) }))
const onDemandEnabled = computed(() => form.offreType !== 'FORFAIT' && form.onDemandEnabled)

const resetListIfEmpty = (list: string[]) => {
  if (!list.length) {
    list.push('')
  }
}

watch(
  () => props.initialData,
  (value) => {
    if (!value) return
    currentSlug.value = value.slug
    isPublished.value = value.estPublie
    form.offreType = value.offreType || 'SORTIE'
    form.onDemandEnabled = value.onDemandEnabled !== false
    form.formatSeance = value.formatSeance || (value.offreType === 'FORFAIT' ? '' : 'JOURNEE')
    form.forfaitDebut = value.forfaitDebut || ''
    form.forfaitFin = value.forfaitFin || ''
    form.nombreSeances = value.nombreSeances != null ? String(value.nombreSeances) : ''
    form.periodeJours = value.periodeJours != null ? String(value.periodeJours) : ''
    form.onDemandFrom = value.onDemandFrom || ''
    form.onDemandUntil = value.onDemandUntil || ''
    seasonal.value = Boolean(value.onDemandFrom || value.onDemandUntil)
    form.titre = value.titre
    form.discipline = value.discipline
    form.lieuLabel = value.lieuLabel
    form.latitude = value.latitude != null ? String(value.latitude) : ''
    form.longitude = value.longitude != null ? String(value.longitude) : ''
    form.prixParPersonne = value.prixParPersonne
    form.jours = value.jours
    form.placesMin = Math.max(1, value.placesMin)
    form.placesMax = value.placesMax
    form.sousTitre = value.sousTitre || ''
    form.transportLabel = value.transportLabel || ''
    form.niveauMinimum = value.niveauMinimum || ''
    form.descriptionCourte = value.descriptionCourte || ''
    form.descriptionLongue = value.descriptionLongue || ''
    form.ageMin = value.ageMin != null ? String(value.ageMin) : ''
    form.ageMax = value.ageMax != null ? String(value.ageMax) : ''
    form.autonomieMini = value.autonomieMini || ''
    form.coverImageUrl = value.coverImageUrl || ''
    coverImageVariants.value = normalizeVariants(value.coverImageVariants || [])
    form.equipementRequis = createList(value.equipementRequis, true)
    form.equipementFourni = createList(value.equipementFourni || null)
    form.hebergementDetails = value.hebergementDetails || ''
    form.inclus = value.inclus || ''
    form.nonInclus = value.nonInclus || ''
    form.objectifs = createTextList(value.objectifs || '')
    form.prerequis = createList(value.prerequis || null)
    form.repasLabel = value.repasLabel || ''
    form.programmeJours = createProgrammeList(value.programmeJours || null)
    if (value.images?.length) {
      galleryImages.splice(
        0,
        galleryImages.length,
        ...value.images
          .slice()
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .map((img) => ({
            url: img.url || '',
            alt: img.alt || '',
            variants: normalizeVariants(img.variants || []),
          })),
      )
    } else {
      galleryImages.splice(0, galleryImages.length, { url: '', alt: '', variants: [] })
    }
  },
  { immediate: true },
)

const addListItem = (list: string[]) => {
  list.push('')
}

const removeListItem = (list: string[], index: number) => {
  if (list.length === 1) {
    list[0] = ''
    return
  }
  list.splice(index, 1)
}

const addGalleryImage = () => {
  galleryImages.push({ url: '', alt: '', variants: [] })
}

const removeGalleryImage = (index: number) => {
  if (galleryUploading.value) return
  for (const key of Object.keys(galleryUploadStates)) delete galleryUploadStates[Number(key)]
  if (galleryImages.length === 1) {
    galleryImages[0] = { url: '', alt: '', variants: [] }
    return
  }
  galleryImages.splice(index, 1)
}

const addProgrammeDay = () => {
  form.programmeJours.push({ titre: '', description: '', lieuLabel: '' })
}

const removeProgrammeDay = (index: number) => {
  if (form.programmeJours.length === 1) {
    form.programmeJours[0] = { titre: '', description: '', lieuLabel: '' }
    return
  }
  form.programmeJours.splice(index, 1)
}

const toListPayload = (list: string[]) => list.map((item) => item.trim()).filter(Boolean)

const parseNumberField = (value: string | number) => {
  if (typeof value === 'number') return value
  if (!value) return null
  const parsed = Number(String(value).replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

const validateBaseFields = () => {
  if (!form.titre.trim()) {
    throw new Error('Ajoute un titre pour créer ta sortie.')
  }
  if (!form.lieuLabel.trim()) {
    throw new Error('Ajoute un lieu.')
  }
  const latitude = parseNumberField(form.latitude)
  const longitude = parseNumberField(form.longitude)
  if ((latitude == null) !== (longitude == null)) {
    throw new Error('Renseigne la latitude et la longitude ensemble.')
  }
  if (latitude != null && (latitude < -90 || latitude > 90)) {
    throw new Error('La latitude doit être comprise entre -90 et 90.')
  }
  if (longitude != null && (longitude < -180 || longitude > 180)) {
    throw new Error('La longitude doit être comprise entre -180 et 180.')
  }
  const priceValue = parseNumberField(form.prixParPersonne)
  if (priceValue == null || priceValue < 0) {
    throw new Error('Indique un prix par personne.')
  }
  const daysValue = parseNumberField(form.jours)
  if (daysValue == null || daysValue < 0.5) {
    throw new Error('Indique le nombre de jours.')
  }
  if (!isHalfDayStep(daysValue)) {
    throw new Error('La durée doit être définie par pas de 0,5 jour.')
  }
  const placesValue = parseNumberField(form.placesMax)
  if (placesValue == null || placesValue < 1) {
    throw new Error('Indique le nombre de places.')
  }
  const minPlacesValue = parseNumberField(form.placesMin) ?? 1
  if (minPlacesValue < 1) {
    throw new Error('Précise le nombre d’inscrits nécessaire pour confirmer le départ (au moins 1).')
  }
  if (form.offreType === 'FORFAIT') {
    if (!Number.isInteger(Number(form.nombreSeances)) || Number(form.nombreSeances) < 2) throw new Error('Précise au moins deux demi-journées, journées ou week-ends.')
    if (!legacyBundle.value && (!form.formatSeance || !form.forfaitDebut || !form.forfaitFin || form.forfaitDebut > form.forfaitFin)) throw new Error('Choisis le format et les dates de début et de fin du forfait.')
  }
  const season = outingSeasonSchema.safeParse({ onDemandFrom: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandFrom : null, onDemandUntil: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandUntil : null })
  if (!season.success) throw new Error(season.error.issues[0]?.message || 'Vérifie la période de réservation.')
  if (minPlacesValue > placesValue) {
    throw new Error('Le minimum de participants ne peut pas dépasser le nombre de places.')
  }
}

const ensureAdventureExists = async () => {
  if (currentSlug.value) {
    return currentSlug.value
  }
  validateBaseFields()
  const slugValue = slugPreview.value
  if (!slugValue) {
    throw new Error('Impossible de générer un slug. Vérifie ton titre.')
  }

  const result = await $fetch('/api/guides/aventures', {
    method: 'POST',
    body: {
      offreType: form.offreType,
      onDemandEnabled: onDemandEnabled.value,
      nombreSeances: form.offreType === 'FORFAIT' ? Number(form.nombreSeances) : null,
      formatSeance: form.offreType === 'FORFAIT' ? form.formatSeance || null : null,
      forfaitDebut: form.offreType === 'FORFAIT' ? form.forfaitDebut || null : null,
      forfaitFin: form.offreType === 'FORFAIT' ? form.forfaitFin || null : null,
      periodeJours: form.offreType === 'FORFAIT' && legacyBundle.value ? Number(form.periodeJours) : null,
      onDemandFrom: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandFrom : null,
      onDemandUntil: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandUntil : null,
      titre: form.titre.trim(),
      slug: slugValue,
      discipline: form.discipline,
      lieuLabel: form.lieuLabel.trim(),
      prixParPersonne: parseNumberField(form.prixParPersonne) ?? 0,
      jours: parseNumberField(form.jours) ?? 0,
      placesMin: parseNumberField(form.placesMin) ?? 0,
      placesMax: parseNumberField(form.placesMax) ?? 0,
    },
  })
  currentSlug.value = result.aventure.slug
  isPublished.value = result.aventure.estPublie ?? false
  emit('created', result.aventure.slug)
  return currentSlug.value
}

const buildPayload = (publish: boolean) => ({
  ...(hasLegacyInlineCover.value
    ? {}
    : {
        coverImageUrl: form.coverImageUrl.trim() || null,
        coverImageVariants: isStoredUploadPath(form.coverImageUrl)
          ? normalizeVariants(coverImageVariants.value)
          : [],
      }),
  offreType: form.offreType,
  onDemandEnabled: onDemandEnabled.value,
  nombreSeances: form.offreType === 'FORFAIT' ? Number(form.nombreSeances) : null,
  formatSeance: form.offreType === 'FORFAIT' ? form.formatSeance || null : null,
  forfaitDebut: form.offreType === 'FORFAIT' ? form.forfaitDebut || null : null,
  forfaitFin: form.offreType === 'FORFAIT' ? form.forfaitFin || null : null,
  periodeJours: form.offreType === 'FORFAIT' && legacyBundle.value ? Number(form.periodeJours) : null,
  onDemandFrom: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandFrom : null,
  onDemandUntil: onDemandEnabled.value && (form.offreType !== 'FORFAIT' || legacyBundle.value) && seasonal.value ? form.onDemandUntil : null,
  titre: form.titre.trim(),
  discipline: form.discipline as AdventureData['discipline'],
  lieuLabel: form.lieuLabel.trim(),
  latitude: parseNumberField(form.latitude),
  longitude: parseNumberField(form.longitude),
  prixParPersonne: parseNumberField(form.prixParPersonne) ?? 0,
  jours: parseNumberField(form.jours) ?? 0,
  placesMin: parseNumberField(form.placesMin) ?? 0,
  placesMax: parseNumberField(form.placesMax) ?? 0,
  sousTitre: form.sousTitre.trim(),
  transportLabel: form.transportLabel.trim(),
  niveauMinimum: form.niveauMinimum.trim(),
  descriptionCourte: form.descriptionCourte.trim(),
  descriptionLongue: form.descriptionLongue.trim(),
  ageMin: parseNumberField(form.ageMin),
  ageMax: parseNumberField(form.ageMax),
  autonomieMini: form.autonomieMini.trim(),
  equipementRequis: toListPayload(form.equipementRequis),
  equipementFourni: toListPayload(form.equipementFourni),
  hebergementDetails: form.hebergementDetails.trim(),
  inclus: form.inclus.trim(),
  nonInclus: form.nonInclus.trim(),
  objectifs: toListPayload(form.objectifs).join('\n'),
  prerequis: toListPayload(form.prerequis),
  repasLabel: form.repasLabel.trim(),
  programmeJours: form.programmeJours
    .map((jour, index) => {
      const rawTitle = jour.titre.trim()
      const rawDescription = jour.description.trim()
      const rawLieu = jour.lieuLabel.trim()
      const hasContent = rawTitle || rawDescription || rawLieu
      if (!hasContent) return null
      return {
        ordre: index + 1,
        titre: rawTitle || `Jour ${index + 1}`,
        description: rawDescription || undefined,
        lieuLabel: rawLieu || undefined,
      }
    })
    .filter(Boolean),
  estPublie: publish,
  ...(hasLegacyInlineGallery.value
    ? {}
    : {
        images: galleryImages
          .map((img, index) => ({
            url: img.url.trim(),
            alt: img.alt.trim(),
            position: index,
            variants: isStoredUploadPath(img.url) ? normalizeVariants(img.variants) : [],
          }))
          .filter((img) => img.url),
      }),
})

const validatePublish = () => {
  const missing: string[] = []
  if (!form.sousTitre.trim()) missing.push('Sous-titre')
  if (!form.niveauMinimum.trim()) missing.push('Niveau minimum')
  if (!form.descriptionCourte.trim() || form.descriptionCourte.trim().length < 10) missing.push('Description courte')
  if (!form.coverImageUrl.trim() || hasLegacyInlineCover.value) missing.push('Image de couverture')
  if (!toListPayload(form.equipementRequis).length) missing.push('Équipement requis')
  if (!form.inclus.trim()) missing.push('Inclus')
  if (!form.nonInclus.trim()) missing.push('Non inclus')

  if (missing.length) {
    errorMessage.value = `Complète ces champs avant de publier : ${missing.join(', ')}.`
    return false
  }
  return true
}

const saveDraft = async () => {
  if (uploadingCover.value || galleryUploading.value) return
  errorMessage.value = null
  successMessage.value = null
  saving.value = true
  try {
    validateBaseFields()
    const slug = await ensureAdventureExists()
    const payload = buildPayload(isPublished.value)
    const result = await $fetch(`/api/guides/aventures/${slug}`, {
      method: 'PUT',
      body: payload,
    })
    isPublished.value = payload.estPublie
    successMessage.value = payload.estPublie ? 'Aventure mise à jour.' : 'Brouillon sauvegardé.'
    if (result?.slug && !currentSlug.value) {
      currentSlug.value = result.slug
    }
  } catch (error: any) {
    errorMessage.value = error?.data?.message || error?.message || 'Impossible de sauvegarder.'
  } finally {
    saving.value = false
  }
}

const publishAdventure = async () => {
  if (uploadingCover.value || galleryUploading.value) return
  errorMessage.value = null
  successMessage.value = null
  if (!validatePublish()) {
    return
  }
  try {
    validateBaseFields()
  } catch (error: any) {
    errorMessage.value = error?.message || 'Complète les informations principales.'
    return
  }
  publishing.value = true
  try {
    const slug = await ensureAdventureExists()
    const payload = buildPayload(true)
    const result = await $fetch(`/api/guides/aventures/${slug}`, {
      method: 'PUT',
      body: payload,
    })
    isPublished.value = true
    successMessage.value = 'Aventure publiée 🎉'
    if (result?.slug) {
      currentSlug.value = result.slug
    }
  } catch (error: any) {
    errorMessage.value = error?.data?.message || error?.message || 'Impossible de publier.'
  } finally {
    publishing.value = false
  }
}

const uploadCoverImage = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  coverUploadError.value = null
  const fileError = validateUploadFile(file, 'cover')
  if (fileError) {
    coverUploadError.value = fileError
    target.value = ''
    return
  }
  uploadingCover.value = true
  try {
    const response = await uploadGuideImage({
      file,
      kind: 'cover',
    })
    form.coverImageUrl = response.url
    coverImageVariants.value = normalizeVariants(response.variants || [])
    successMessage.value = 'Image de couverture mise à jour.'
    imagesToShare.value.push({ url: response.url, variants: normalizeVariants(response.variants || []) })
  } catch (error: any) {
    coverUploadError.value = error?.data?.message || 'Échec du téléversement.'
  } finally {
    uploadingCover.value = false
    target.value = ''
  }
}

const uploadGalleryImage = async (event: Event, index: number) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  const image = galleryImages[index]
  galleryUploadStates[index] = galleryUploadStates[index] || { loading: false, error: null }
  galleryUploadStates[index].error = null
  const fileError = validateUploadFile(file, 'gallery')
  if (fileError) {
    galleryUploadStates[index].error = fileError
    target.value = ''
    return
  }
  galleryUploadStates[index].loading = true
  try {
    const response = await uploadGuideImage({
      file,
      kind: 'gallery',
    })
    image.url = response.url
    image.variants = normalizeVariants(response.variants || [])
    successMessage.value = 'Photo ajoutée à la galerie.'
    imagesToShare.value.push({ url: response.url, variants: image.variants, alt: image.alt })
  } catch (error: any) {
    galleryUploadStates[index].error = error?.data?.message || 'Échec du téléversement.'
  } finally {
    galleryUploadStates[index].loading = false
    target.value = ''
  }
}
</script>

<template>
  <div>
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-amber-700">
          {{ mode === 'create' ? 'Création d’une sortie' : 'Éditeur de sortie' }}
        </p>
        <h1 class="text-3xl font-semibold">
          {{ form.titre || 'Nouvelle sortie' }}
        </h1>
        <p class="text-sm text-slate-600">
          Complète toutes les infos pour rendre ta sortie irrésistible.
        </p>
      </div>
      <div class="flex flex-col items-start gap-3 sm:items-end">
        <span
          class="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide"
          :class="isPublished ? 'border-amber-200 text-amber-700' : 'border-amber-200 text-amber-700'"
        >
          {{ isPublished ? 'Publié' : 'Brouillon' }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/10 transition hover:bg-amber-300 disabled:opacity-50"
          :disabled="saving || publishing || uploadingCover || galleryUploading"
          @click="saveDraft"
        >
          <span v-if="saving" class="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-transparent" />
          <span>Enregistrer</span>
        </button>
      </div>
    </div>

    <form class="mt-8 space-y-8" @submit.prevent="saveDraft">
      <div
        v-if="hasLegacyInlineMedia"
        class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700"
      >
        Cette sortie contient encore des images anciennes stockées inline.
        Elles ne sont plus renvoyées à l’enregistrement pour éviter l’erreur 413.
        Remplace-les par une URL d’image ou un nouveau téléversement.
        <span v-if="hasLegacyInlineGallery">
          {{ inlineGalleryImageCount }} image<span v-if="inlineGalleryImageCount > 1">s</span> de galerie sont concernées.
        </span>
      </div>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 sm:p-6">
        <h2 class="text-xl font-semibold">Informations principales</h2>
        <section class="space-y-4 rounded-2xl border border-amber-200 bg-amber-50/50 p-3 sm:p-5">
          <fieldset class="space-y-3">
            <legend class="text-sm font-semibold">Comment souhaites-tu organiser ta sortie ?</legend>
            <div class="grid gap-3 sm:grid-cols-2">
              <label
                class="flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition focus-within:ring-2 focus-within:ring-sky-600 focus-within:ring-offset-2"
                :class="form.offreType === 'SORTIE' ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'"
              >
                <input v-model="form.offreType" type="radio" name="outing-offer-type" value="SORTIE" class="mt-1 shrink-0 accent-amber-500" />
                <span class="space-y-2">
                  <span class="block font-semibold">Sortie d’escalade</span>
                  <span class="block text-sm text-slate-600">Une demi-journée, une journée ou plusieurs jours consécutifs. Programme tes départs et choisis de proposer aussi d’autres dates à la demande.</span>
                </span>
              </label>
              <label
                class="flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition focus-within:ring-2 focus-within:ring-sky-600 focus-within:ring-offset-2"
                :class="form.offreType === 'FORFAIT' ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'"
              >
                <input v-model="form.offreType" type="radio" name="outing-offer-type" value="FORFAIT" class="mt-1 shrink-0 accent-amber-500" />
                <span class="space-y-2">
                  <span class="block font-semibold">Forfait de plusieurs séances</span>
                  <span class="block text-sm text-slate-600">Un nombre de demi-journées, de journées ou de week-ends, à réaliser entre deux dates fixes. Une inscription et un prix pour le forfait complet. Le grimpeur s’inscrit sans choisir de date de séance ; tu organises ensuite les séances avec lui pendant cette période.</span>
                </span>
              </label>
            </div>
          </fieldset>
          <p v-if="form.offreType !== 'FORFAIT'" class="text-sm text-slate-600">Enregistre ta sortie puis ajoute les départs depuis Mes sorties.</p>
          <div v-if="form.offreType === 'SORTIE'" class="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <label class="flex cursor-pointer items-start gap-3 text-sm font-semibold">
              <input v-model="form.onDemandEnabled" type="checkbox" class="mt-0.5 rounded border-slate-300 accent-amber-500" aria-describedby="on-demand-explanation" />
              Permettre aussi la réservation à la demande
            </label>
            <p id="on-demand-explanation" class="text-sm text-slate-600">{{ form.onDemandEnabled ? 'En plus de tes départs programmés, les grimpeurs peuvent choisir une date dans tes disponibilités. La première réservation ouvre un départ que d’autres peuvent rejoindre.' : 'Seuls les départs que tu programmes sont réservables. Ajoute au moins un départ futur pour publier ta sortie.' }}</p>
          </div>
          <p v-if="onDemandEnabled" class="text-sm text-slate-600">Pour ouvrir de nouveaux créneaux à la demande, <NuxtLink to="/moniteurs/disponibilites" class="font-semibold text-sky-800 underline">connecte ton agenda et définis tes plages réservables</NuxtLink>.</p>
          <div v-if="onDemandEnabled && form.offreType !== 'FORFAIT'" class="space-y-3 rounded-xl border border-amber-200 bg-white p-4" data-outing-season>
            <label class="flex items-start gap-3 text-sm font-semibold">
              <input v-model="seasonal" type="checkbox" class="mt-0.5 rounded border-slate-300" />
              Limiter les dates à la demande à une période
            </label>
            <p class="text-sm text-slate-600">Définis la saison de cette sortie, par exemple pour tenir compte des conditions dans la région. Seules tes disponibilités comprises dans cette période seront proposées.</p>
            <div v-if="seasonal" class="grid gap-4 sm:grid-cols-2">
              <label class="text-sm font-semibold">Date de début<input v-model="form.onDemandFrom" type="date" required class="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3" /></label>
              <label class="text-sm font-semibold">Date de fin incluse<input v-model="form.onDemandUntil" type="date" :min="form.onDemandFrom || undefined" required class="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3" /></label>
              <p class="text-sm text-slate-600 sm:col-span-2">La sortie doit tenir entièrement dans cette période, même si elle dure plusieurs jours. Tes plages réservables, exclusions, préavis et Google Agenda restent pris en compte. Les départs déjà programmés sont conservés.</p>
            </div>
          </div>
          <div v-if="form.offreType === 'FORFAIT'" class="space-y-4 rounded-xl border border-amber-200 bg-white p-4" data-bundle-fields>
            <fieldset>
              <legend class="text-sm font-semibold">Quel format proposes-tu ?</legend>
              <div class="mt-3 grid gap-2 sm:grid-cols-3">
                <label v-for="format in bundleFormats" :key="format.value" class="flex cursor-pointer items-center gap-2 rounded-xl border-2 p-3 text-sm font-semibold transition focus-within:ring-2 focus-within:ring-sky-600" :class="form.formatSeance === format.value ? 'border-amber-400 bg-amber-50' : 'border-slate-200 hover:border-amber-300'">
                  <input v-model="form.formatSeance" type="radio" name="bundle-format" :value="format.value" :required="!legacyBundle" class="shrink-0 accent-amber-500" />
                  {{ format.label }}
                </label>
              </div>
            </fieldset>
            <label class="block text-sm font-semibold">Nombre de {{ bundleFormat(form.formatSeance)?.plural || 'séances' }}
              <input v-model="form.nombreSeances" type="number" min="2" max="100" required class="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3" />
            </label>
            <fieldset>
              <legend class="text-sm font-semibold">Période pour réaliser le forfait</legend>
              <div class="mt-3 grid gap-4 sm:grid-cols-2">
                <label class="text-sm font-semibold">Date de début<input v-model="form.forfaitDebut" type="date" :required="!legacyBundle" class="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3" /></label>
                <label class="text-sm font-semibold">Date de fin incluse<input v-model="form.forfaitFin" type="date" :min="form.forfaitDebut || undefined" :required="!legacyBundle" class="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3" /></label>
              </div>
            </fieldset>
            <p v-if="Number(form.nombreSeances) >= 2 && (legacyBundle || (form.forfaitDebut && form.forfaitFin))" class="rounded-lg bg-amber-50 p-3 text-sm font-semibold">{{ bundleSummary }}</p>
            <p v-if="legacyBundle" class="text-sm text-slate-600">Ce forfait existant conserve sa durée de {{ formatDurationDays(Number(form.jours)) }} par séance. Choisis un format et des dates pour passer à une période fixe.</p>
            <p v-if="form.formatSeance === 'WEEK_END'" class="text-sm text-slate-600">Chaque week-end comprend deux journées complètes, du samedi matin au dimanche en fin de journée.</p>
            <p class="text-sm text-slate-600">L’inscription porte sur le forfait complet, sans choisir de date de première séance. Tu organises toutes les séances avec les inscrits pendant cette période. Le prix couvre l’ensemble du forfait. Aucune connexion Google Agenda n’est nécessaire.</p>
          </div>
        </section>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Titre</label>
            <input
              v-model="form.titre"
              type="text"
              placeholder="Ex: Grande voie au Verdon"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Discipline</label>
            <select
              v-model="form.discipline"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            >
              <option value="FALAISE">Falaise</option>
              <option value="GRANDE_VOIE">Grande voie</option>
              <option value="BLOC">Bloc</option>
              <option value="TRAD">Terrain d'aventure</option>
              <option value="VIA_FERRATA">Via ferrata</option>
            </select>
          </div>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Lieu</label>
            <input
              v-model="form.lieuLabel"
              type="text"
              placeholder="Ex: Presles, Vercors"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">{{ form.offreType === 'FORFAIT' ? 'Prix du forfait complet par personne (€)' : 'Prix par personne (€)' }}</label>
            <input
              v-model="form.prixParPersonne"
              min="0"
              type="number"
              placeholder="Ex: 220"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
        </div>

        <div class="grid gap-4" :class="form.offreType === 'FORFAIT' ? 'md:grid-cols-2' : 'md:grid-cols-3'">
          <div v-if="form.offreType !== 'FORFAIT'" class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Durée (jours)</label>
            <input
              v-model="form.jours"
              min="0.5"
              max="30"
              type="number"
              step="0.5"
              inputmode="decimal"
              placeholder="Ex: 2.5"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
            <p class="text-xs text-slate-500">
              Tu peux saisir des demi-journées, par exemple {{ formatDurationDays(2.5) }}.
            </p>
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">{{ form.offreType === 'FORFAIT' ? 'Inscrits nécessaires pour confirmer le forfait' : 'Inscrits nécessaires pour confirmer le départ' }}</label>
            <input
              v-model="form.placesMin"
              min="1"
              max="20"
              type="number"
              placeholder="Ex: 4"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
            <p class="text-xs text-slate-500">
              {{ form.offreType === 'FORFAIT' ? 'Les inscriptions au forfait sont ouvertes avant ce seuil. L’organisation se poursuit sur WhatsApp.' : 'Le départ est ouvert aux réservations avant ce seuil. La suite est organisée sur WhatsApp.' }}
            </p>
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Places max</label>
            <input
              v-model="form.placesMax"
              min="1"
              max="20"
              type="number"
              placeholder="Ex: 6"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Latitude GPS</label>
            <input
              v-model="form.latitude"
              type="number"
              step="any"
              inputmode="decimal"
              placeholder="Ex: 44.9142"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Longitude GPS</label>
            <input
              v-model="form.longitude"
              type="number"
              step="any"
              inputmode="decimal"
              placeholder="Ex: 5.3431"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <p>
            Ajoute un vrai point GPS pour activer la carte, améliorer le lien Google Maps et enrichir le référencement local.
          </p>
          <a
            v-if="googleMapsEditorLink"
            :href="googleMapsEditorLink"
            target="_blank"
            rel="noopener"
            class="inline-flex items-center gap-2 rounded-full border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:border-amber-200 hover:text-amber-700"
          >
            Ouvrir dans Google Maps
          </a>
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <h2 class="text-xl font-semibold">Présentation</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
              <label>Sous-titre</label>
              <span class="text-[10px] text-amber-700">Requis pour publier</span>
            </div>
            <input
              v-model="form.sousTitre"
              type="text"
              placeholder="Ex: Deux jours pour progresser en grande voie"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Transport</label>
            <input
              v-model="form.transportLabel"
              type="text"
              placeholder="Ex: Covoiturage depuis Grenoble"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
              <label>Niveau minimum</label>
              <span class="text-[10px] text-amber-700">Requis pour publier</span>
            </div>
            <input
              v-model="form.niveauMinimum"
              type="text"
              placeholder="Ex: 5c en tête"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Âge min</label>
              <input
                v-model="form.ageMin"
                type="number"
                min="0"
                placeholder="Ex: 14"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
              />
            </div>
            <div class="space-y-2">
              <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Âge max</label>
              <input
                v-model="form.ageMax"
                type="number"
                min="0"
                placeholder="Ex: 65"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-2">
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Autonomie</label>
            <input
              v-model="form.autonomieMini"
              type="text"
              placeholder="Ex: Assurage en tête + manip' haut de voie"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
          </div>
          <div class="space-y-3">
            <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
              <label>Cover image URL</label>
              <span class="text-[10px] text-amber-700">Requis pour publier</span>
            </div>
            <input
              v-model="form.coverImageUrl"
              type="text"
              placeholder="https://…"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
            />
            <p class="text-xs text-slate-500">
              Colle l’URL d’une photo ou téléverse une image JPG/PNG/WebP (max 4,5 Mo). Les variantes optimisées sont générées automatiquement.
            </p>
            <p class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Assure-toi d’utiliser une photo dont tu détiens les droits, ou une photo libre de droits autorisée pour un usage commercial.
            </p>
            <div v-if="isClient" class="space-y-2">
              <div class="flex flex-wrap items-center gap-3">
                <label class="inline-flex cursor-pointer items-center gap-3 rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white">
                  <span v-if="!uploadingCover">Téléverser une image</span>
                  <span v-else class="inline-flex items-center gap-2">
                    <span class="h-3 w-3 animate-spin rounded-full border-2 border-slate-200 border-t-transparent"></span>
                    Upload en cours…
                  </span>
                  <input
                    type="file"
                    class="sr-only"
                    accept="image/png,image/jpeg,image/webp"
                    :disabled="uploadingCover"
                    @change="uploadCoverImage"
                  />
                </label>
                <button type="button" :disabled="uploadingCover" class="rounded-full border border-amber-200 px-4 py-2 text-sm font-semibold text-amber-700 transition hover:bg-amber-50 disabled:opacity-50" @click="imageBankTarget = 'cover'">
                  Utiliser une image de la Brigade
                </button>
              </div>
              <p v-if="coverUploadError" class="text-xs text-red-700">
                {{ coverUploadError }}
              </p>
            </div>
            <p v-else class="text-xs text-slate-500">
              Téléversement disponible après chargement complet de la page.
            </p>
            <div class="space-y-2">
              <p class="text-xs uppercase tracking-[0.3em] text-slate-500">Aperçu</p>
              <div class="relative aspect-video overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                <img
                  v-if="form.coverImageUrl"
                  :src="form.coverImageUrl"
                  alt="Image de couverture"
                  class="absolute inset-0 h-full w-full object-cover"
                />
                <div v-else class="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
                  Aucune image
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <h2 class="text-xl font-semibold">Descriptions</h2>
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
            <label>Description courte</label>
            <span class="text-[10px] text-amber-700">Requis pour publier</span>
          </div>
          <textarea
            v-model="form.descriptionCourte"
            rows="3"
            placeholder="Résumé en quelques phrases : ambiance, niveau, objectifs…"
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
        <div class="space-y-2">
          <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Description longue</label>
          <textarea
            v-model="form.descriptionLongue"
            rows="6"
            placeholder="Décris le déroulé, les spots, le rythme des journées, etc."
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
            <span>Objectifs</span>
            <button type="button" class="text-[10px] font-semibold text-amber-700" @click="addListItem(form.objectifs)">
              + Ajouter
            </button>
          </div>
          <div class="space-y-2">
            <div
              v-for="(item, index) in form.objectifs"
              :key="`obj-${index}`"
              class="flex items-center gap-2"
            >
              <input
                v-model="form.objectifs[index]"
                type="text"
                placeholder="Ex: Gagner en autonomie dans les manips de relais"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                @blur="resetListIfEmpty(form.objectifs)"
              />
              <button type="button" class="text-xs text-slate-500 hover:text-red-700" @click="removeListItem(form.objectifs, index)">×</button>
            </div>
          </div>
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-semibold">Programme jour par jour</h2>
            <p class="text-sm text-slate-600">
              Optionnel. Décris le déroulé pour aider les grimpeur·euse·s à se projeter.
            </p>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-full border border-amber-200 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-700 transition hover:border-amber-200"
            @click="addProgrammeDay"
          >
            + Ajouter une journée
          </button>
        </div>

        <div class="space-y-4">
          <div
            v-for="(jour, index) in form.programmeJours"
            :key="`programme-${index}`"
            class="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200"
          >
            <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
              <span>Jour {{ index + 1 }}</span>
              <button
                type="button"
                class="text-[10px] font-semibold text-red-700 hover:text-red-700"
                :disabled="galleryUploading"
                @click="removeProgrammeDay(index)"
              >
                Retirer
              </button>
            </div>
            <div class="grid gap-3 md:grid-cols-2">
              <div class="space-y-2">
                <label class="text-[11px] uppercase tracking-[0.3em] text-slate-500">Titre</label>
                <input
                  v-model="jour.titre"
                  type="text"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                  placeholder="Ex: Approche & premières voies"
                />
              </div>
              <div class="space-y-2">
                <label class="text-[11px] uppercase tracking-[0.3em] text-slate-500">Lieu</label>
                <input
                  v-model="jour.lieuLabel"
                  type="text"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                  placeholder="Ex: Presles"
                />
              </div>
            </div>
            <div class="space-y-2">
              <label class="text-[11px] uppercase tracking-[0.3em] text-slate-500">Description</label>
              <textarea
                v-model="jour.description"
                rows="3"
                class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                placeholder="Ex: Échauffement, choix des voies, coaching technique."
              />
            </div>
          </div>
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <h2 class="text-xl font-semibold">Pré-requis & équipement</h2>

        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-3">
            <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
              <span>Équipement requis</span>
              <span class="text-[10px] uppercase tracking-[0.3em] text-amber-700">Requis pour publier</span>
              <button type="button" class="text-[10px] font-semibold text-amber-700" @click="addListItem(form.equipementRequis)">
                + Ajouter
              </button>
            </div>
            <div class="space-y-2">
              <div
                v-for="(item, index) in form.equipementRequis"
                :key="`req-${index}`"
                class="flex items-center gap-2"
              >
                <input
                  v-model="form.equipementRequis[index]"
                  type="text"
                  placeholder="Ex: Chaussons, baudrier, casque"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                  @blur="resetListIfEmpty(form.equipementRequis)"
                />
                <button type="button" class="text-xs text-slate-500 hover:text-red-700" @click="removeListItem(form.equipementRequis, index)">×</button>
              </div>
            </div>
          </div>

          <div class="space-y-3">
            <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
              <span>Équipement fourni</span>
              <button type="button" class="text-[10px] font-semibold text-amber-700" @click="addListItem(form.equipementFourni)">
                + Ajouter
              </button>
            </div>
            <div class="space-y-2">
              <div
                v-for="(item, index) in form.equipementFourni"
                :key="`four-${index}`"
                class="flex items-center gap-2"
              >
                <input
                  v-model="form.equipementFourni[index]"
                  type="text"
                  placeholder="Ex: Corde, dégaines, matériel collectif"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                  @blur="resetListIfEmpty(form.equipementFourni)"
                />
                <button type="button" class="text-xs text-slate-500 hover:text-red-700" @click="removeListItem(form.equipementFourni, index)">×</button>
              </div>
            </div>
          </div>
        </div>

        <div class="space-y-3">
          <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
            <span>Pré-requis</span>
            <button type="button" class="text-[10px] font-semibold text-amber-700" @click="addListItem(form.prerequis)">
              + Ajouter
            </button>
          </div>
          <div class="space-y-2">
            <div
              v-for="(item, index) in form.prerequis"
              :key="`pre-${index}`"
              class="flex items-center gap-2"
            >
              <input
                v-model="form.prerequis[index]"
                type="text"
                placeholder="Ex: Être à l’aise en 5c"
                class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                @blur="resetListIfEmpty(form.prerequis)"
              />
              <button type="button" class="text-xs text-slate-500 hover:text-red-700" @click="removeListItem(form.prerequis, index)">×</button>
            </div>
          </div>
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <h2 class="text-xl font-semibold">Vie sur place</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Hébergement / détails</label>
          <textarea
            v-model="form.hebergementDetails"
            rows="3"
            placeholder="Ex: Gîte partagé à 5 min des falaises"
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
        <div class="space-y-2">
          <label class="text-xs uppercase tracking-[0.3em] text-slate-500">Repas / restauration</label>
          <textarea
            v-model="form.repasLabel"
            rows="3"
            placeholder="Ex: Pique-nique le midi, resto le soir"
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
        </div>
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
            <label>Inclus</label>
            <span class="text-[10px] text-amber-700">Requis pour publier</span>
          </div>
          <textarea
            v-model="form.inclus"
            rows="3"
            placeholder="Ex: Encadrement + matériel collectif"
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.3em] text-slate-500">
            <label>Non inclus</label>
            <span class="text-[10px] text-amber-700">Requis pour publier</span>
          </div>
          <textarea
            v-model="form.nonInclus"
            rows="3"
            placeholder="Ex: Transport, hébergement, repas"
            class="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
          />
        </div>
      </section>

      <section class="space-y-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-semibold">Photos de la sortie</h2>
            <p class="text-sm text-slate-600">Ajoute quelques images pour illustrer la sortie.</p>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-full border border-amber-200 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-700 transition hover:border-amber-200"
            @click="addGalleryImage"
          >
            + Ajouter une photo
          </button>
        </div>
        <p class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          Ajoute uniquement des photos dont tu détiens les droits, ou des photos libres de droits autorisées pour un usage commercial.
        </p>

        <div class="space-y-4">
          <div
            v-for="(image, index) in galleryImages"
            :key="`gallery-${index}`"
            class="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200"
          >
            <div class="flex items-center justify-between text-xs uppercase tracking-[0.3em] text-slate-500">
              <span>Photo {{ index + 1 }}</span>
              <button
                type="button"
                class="text-[10px] font-semibold text-red-700 hover:text-red-700"
                @click="removeGalleryImage(index)"
              >
                Retirer
              </button>
            </div>
            <div class="grid gap-3 md:grid-cols-[2fr_1fr] md:items-start">
              <div class="space-y-2">
                <label class="text-[11px] uppercase tracking-[0.3em] text-slate-500">URL de l’image</label>
                <input
                  v-model="image.url"
                  type="text"
                  placeholder="https://…"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                />
                <div v-if="isClient" class="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-white">
                    <span v-if="!galleryUploadStates[index]?.loading">Téléverser une image</span>
                    <span v-else class="inline-flex items-center gap-2">
                      <span class="h-3 w-3 animate-spin rounded-full border-2 border-slate-200 border-t-transparent"></span>
                      Upload…
                    </span>
                    <input
                      type="file"
                      class="sr-only"
                      accept="image/png,image/jpeg,image/webp"
                      :disabled="galleryUploadStates[index]?.loading"
                      @change="(event) => uploadGalleryImage(event, index)"
                    />
                  </label>
                  <button type="button" :disabled="galleryUploadStates[index]?.loading" class="rounded-full border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-50 disabled:opacity-50" @click="imageBankTarget = image">
                    Utiliser une image de la Brigade
                  </button>
                  <span v-if="galleryUploadStates[index]?.error" class="text-red-700">
                    {{ galleryUploadStates[index]?.error }}
                  </span>
                </div>
                <p class="text-xs text-slate-500">
                  Upload JPG/PNG/WebP, 4,5 Mo max par image.
                </p>
              </div>
              <div class="space-y-2">
                <label class="text-[11px] uppercase tracking-[0.3em] text-slate-500">Texte alternatif</label>
                <input
                  v-model="image.alt"
                  type="text"
                  class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-amber-200 focus:outline-none"
                  placeholder="Ex: Voie en dalle au coucher du soleil"
                />
              </div>
            </div>
            <div class="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div class="aspect-video overflow-hidden rounded-xl bg-slate-50">
                <img
                  v-if="image.url"
                  :src="image.url"
                  class="h-full w-full object-cover"
                  alt="Aperçu"
                />
                <div v-else class="flex h-full items-center justify-center text-sm text-slate-500">
                  Aucun visuel
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        <button
          type="submit"
          class="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/10 transition hover:bg-amber-300 disabled:opacity-50"
          :disabled="saving || publishing || uploadingCover || galleryUploading"
        >
          <span v-if="saving" class="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-transparent" />
          <span>Enregistrer</span>
        </button>
      </div>

      <p v-if="successMessage" class="text-sm text-amber-700">{{ successMessage }}</p>
      <p v-if="errorMessage" class="text-sm text-red-700">{{ errorMessage }}</p>
    </form>
    <BrigadeImagePicker v-if="imageBankTarget" @select="selectBrigadeImage" @close="imageBankTarget = null" />
    <BrigadeImageShareDialog v-if="imagesToShare.length && !imageBankTarget" :key="imagesToShare[0].url" :image="imagesToShare[0]" :suggested-folder="form.lieuLabel" @close="imagesToShare.shift()" @shared="imageShared" />
  </div>
</template>
