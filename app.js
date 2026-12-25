// =============================================================================
// FoodPrint 2.3 · Dual-Entry + Edit + AMap Auto Price & Open Hours Sync
// =============================================================================
const CFG = window.FOODPRINT_CONFIG || {};
const HAS_SUPABASE = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
const HAS_AMAP = Boolean(CFG.AMAP_WEB_KEY);
const HAS_GOOGLE_MAPS = Boolean(CFG.GOOGLE_MAPS_API_KEY);
const sb = HAS_SUPABASE && window.supabase
  ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY)
  : null;

const REGION = document.body?.dataset?.region === 'overseas' ? 'overseas' : 'cn';
const IS_OVERSEAS = REGION === 'overseas';

const CATEGORIES = {
  all:        { label: '全部', emoji: '✦', color: '#18181B', softBg: '#F4F4F5', tint: '#F5F4F0' },
  restaurant: { label: '餐厅', emoji: '🍴', color: '#B85D3B', softBg: '#FDF2EE', tint: '#FBF1EC' },
  cafe:       { label: '咖啡甜品', emoji: '☕', color: '#855A32', softBg: '#F9F3EC', tint: '#F8F2EA' },
  bar:        { label: '酒吧', emoji: '🍸', color: '#4E3D60', softBg: '#F4F1F7', tint: '#F3EFF7' },
  attraction: { label: '景点', emoji: '📸', color: '#46684A', softBg: '#EFF5F0', tint: '#EEF4EF' }
};

const PRESET_TAGS = [
  '超级美味', '适合聊天', '拍照氛围', '值得二刷',
  '适合独食', '约会首选', '性价比高', '安静放空',
  '深夜好去处', '需要预约'
];

const DEMO_PLACES = [
  {
    id: 'demo-1',
    name: '禾木·季节料理 Bistro',
    category: 'restaurant',
    country: '中国',
    city: '深圳',
    address: '福田区福华三路 COCO Park 周边',
    lat: 22.53633,
    lng: 114.04898,
    rating1: 3,
    rating2: 3,
    price: '¥188',
    tags: ['超级美味', '值得二刷', '约会首选'],
    review: '每次不知道吃什么都会回访的宝藏小馆，光线和出品都很稳。',
    notes: '营业时间：11:30-14:30, 17:30-22:00\n周末晚餐建议提前一天订窗边位。',
    created_at: '2026-12-10T10:00:00Z'
  },
  {
    id: 'demo-2',
    name: '屿白手冲咖啡实验室',
    category: 'cafe',
    country: '中国',
    city: '深圳',
    address: '南山区华侨城创意文化园 OCT-LOFT',
    lat: 22.54065,
    lng: 113.99107,
    rating1: 3,
    rating2: 3,
    price: '¥42',
    tags: ['拍照氛围', '适合聊天', '安静放空'],
    review: '藏在创意园老厂房树影里的洞石吧台，冰 Dirty 和巴斯克蛋糕很绝。',
    notes: '营业时间：10:00-19:30\n下午三点斜阳洒在桌面最好看。',
    created_at: '2026-12-08T10:00:00Z'
  },
  {
    id: 'demo-3',
    name: 'Koffee Mameya 表参道风味馆',
    category: 'cafe',
    country: '日本',
    city: '东京',
    address: '东京都港区表参道周边',
    lat: 35.66515,
    lng: 139.71252,
    rating1: 3,
    rating2: 2,
    price: '¥95',
    tags: ['超级美味', '适合独食', '值得二刷'],
    review: '一对一选豆冲煮体验极佳，顺便带两包小众烘焙商熟豆回深圳。',
    notes: '营业时间：10:00-18:00\n无堂食座位，工作日早十点基本不用排队。',
    created_at: '2026-12-01T10:00:00Z'
  }
];

const state = {
  allPlaces: [],
  places: [],
  user: null,
  isSaving: false,
  editingPlaceId: null,
  activeTab: 'map',
  selectedCity: 'all',
  selectedCategory: 'all',
  searchQuery: '',
  sortBy: 'newest',
  selectedPlaceId: null,
  overseasTileStyle: 'esri',
  pickingLocation: false,
  pendingDeleteId: null,
  poiSource: IS_OVERSEAS ? 'global' : (HAS_AMAP ? 'cn' : 'global'),
  formCat: 'restaurant',
  formRating1: 3,
  formRating2: 3,
  formLat: IS_OVERSEAS ? 35.6762 : 22.53633,
  formLng: IS_OVERSEAS ? 139.6503 : 114.04898,
  formTags: []
};

function canEdit() {
  return !HAS_SUPABASE || Boolean(state.user);
}

// =============================================================================
// BUSINESS INFO HELPERS (Open Hours + Exact Price Formatting)
// =============================================================================
function cleanAmapStr(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function formatAmapCost(costRaw) {
  const num = parseFloat(cleanAmapStr(costRaw));
  if (!Number.isFinite(num) || num < 0) return '';
  if (num === 0) return '免费';
  return `¥${Math.round(num)}`;
}

function normalizePriceInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s === '0' || s === '¥0') return '免费';
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return n === 0 ? '免费' : `¥${Number.isInteger(n) ? n : n}`;
  }
  return s;
}

function formatDisplayPrice(price, category) {
  const s = String(price || '').trim();
  if (!s) return '';
  if (s === '免费' || /人均|\/人|门票|内|-|\+/.test(s)) return s;
  if (/^[¥￥$€£]/.test(s)) {
    return category === 'attraction' ? `门票 ${s}` : `人均 ${s}`;
  }
  return s;
}

function parsePlaceNotes(rawNotes) {
  const lines = String(rawNotes || '').split(/\r?\n/);
  let openHours = '';
  const remarkLines = [];
  for (const line of lines) {
    const m = line.match(/^\s*营业时间[：:]\s*(.+)\s*$/);
    if (m && !openHours) {
      openHours = m[1].trim();
    } else if (line.trim() !== '') {
      remarkLines.push(line);
    }
  }
  return { openHours, remark: remarkLines.join('\n').trim() };
}

function packPlaceNotes(openHours, remark) {
  const oh = String(openHours || '').trim();
  const rm = String(remark || '').trim();
  if (oh && rm) return `营业时间：${oh}\n${rm}`;
  if (oh) return `营业时间：${oh}`;
  return rm;
}

// =============================================================================
// COORDINATE & REGION HELPERS (WGS-84 <-> GCJ-02)
// =============================================================================
function isInChina(lat, lng) {
  return lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55;
}

function isDomesticPlace(p) {
  const country = String(p?.country || '').trim().toLowerCase();
  if (country) {
    if (
      country === '中国' ||
      country.startsWith('中国') ||
      country === 'china' ||
      country === 'cn' ||
      country === 'prc' ||
      ['香港', '澳门', '台湾', 'hong kong', 'macau', 'macao', 'taiwan'].includes(country)
    ) {
      return true;
    }
    return false;
  }
  return isInChina(Number(p?.lat), Number(p?.lng));
}

function syncRegionPlaces() {
  state.places = state.allPlaces.filter(p => (IS_OVERSEAS ? !isDomesticPlace(p) : isDomesticPlace(p)));
}

function deltaGcj(lat, lng) {
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const pi = Math.PI;
  const x = lng - 105.0, y = lat - 35.0;
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  dLat += (20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0 / 3.0;
  dLat += (20.0 * Math.sin(y * pi) + 40.0 * Math.sin(y / 3.0 * pi)) * 2.0 / 3.0;
  dLat += (160.0 * Math.sin(y / 12.0 * pi) + 320 * Math.sin(y * pi / 30.0)) * 2.0 / 3.0;

  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  dLng += (20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0 / 3.0;
  dLng += (20.0 * Math.sin(x * pi) + 40.0 * Math.sin(x / 3.0 * pi)) * 2.0 / 3.0;
  dLng += (150.0 * Math.sin(x / 12.0 * pi) + 300.0 * Math.sin(x / 30.0 * pi)) * 2.0 / 3.0;

  const radLat = lat / 180.0 * pi;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * pi);
  dLng = (dLng * 180.0) / (a / sqrtMagic * Math.cos(radLat) * pi);
  return { dLat, dLng };
}

function wgs84ToGcj02(lat, lng) {
  if (!isInChina(lat, lng)) return { lat, lng };
  const { dLat, dLng } = deltaGcj(lat, lng);
  return { lat: lat + dLat, lng: lng + dLng };
}

function gcj02ToWgs84(lat, lng) {
  if (!isInChina(lat, lng)) return { lat, lng };
  const { dLat, dLng } = deltaGcj(lat, lng);
  return { lat: lat - dLat, lng: lng - dLng };
}

// =============================================================================
// MAP INITIALIZATION (REGION-DEDICATED TILE LAYERS)
// =============================================================================
const initialCenter = IS_OVERSEAS
  ? [35.6762, 139.6503]
  : (window.innerWidth >= 1024 ? [22.538, 113.955] : [22.538, 114.015]);

const map = L.map('map', {
  center: initialCenter,
  zoom: IS_OVERSEAS ? 11 : 12,
  zoomControl: false,
  attributionControl: true
});

const amapLayer = L.tileLayer(
  'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
  { maxZoom: 18, subdomains: '1234', className: 'amap-editorial-tiles', attribution: '&copy; 高德地图' }
);

const esriLayer = L.tileLayer(
  'https://services.arcgisonline.com/arcgis/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 18, className: 'overseas-editorial-tiles', attribution: 'Tiles &copy; Esri' }
);

const cartoLayer = L.tileLayer(
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  { maxZoom: 19, subdomains: 'abcd', attribution: '&copy; OpenStreetMap &copy; CARTO' }
);

if (IS_OVERSEAS) {
  esriLayer.addTo(map);
} else {
  amapLayer.addTo(map);
}

function toDisplayLatLng(lat, lng) {
  if (!IS_OVERSEAS && isInChina(lat, lng)) {
    const g = wgs84ToGcj02(lat, lng);
    return [g.lat, g.lng];
  }
  return [lat, lng];
}
const markersLayer = L.layerGroup().addTo(map);

map.on('click', async (e) => {
  if (state.pickingLocation) {
    let lat = e.latlng.lat, lng = e.latlng.lng;
    if (!IS_OVERSEAS && isInChina(lat, lng)) {
      const wgs = gcj02ToWgs84(lat, lng);
      lat = wgs.lat; lng = wgs.lng;
    }
    state.formLat = Number(lat.toFixed(5));
    state.formLng = Number(lng.toFixed(5));
    document.getElementById('fCoordDisplay').textContent = `${state.formLat}, ${state.formLng}`;
    exitPickMode(true);
    showToast('已更新坐标，正在解析城市...');
    await reverseGeocode(state.formLat, state.formLng);
    return;
  }
  if (state.selectedPlaceId && window.innerWidth < 1024) {
    closeDetailSheet();
  }
});

async function reverseGeocode(lat, lng) {
  try {
    if (!IS_OVERSEAS && isInChina(lat, lng) && HAS_AMAP) {
      const gcj = wgs84ToGcj02(lat, lng);
      const res = await fetch(`https://restapi.amap.com/v3/geocode/regeo?key=${encodeURIComponent(CFG.AMAP_WEB_KEY)}&location=${gcj.lng.toFixed(6)},${gcj.lat.toFixed(6)}`);
      if (res.ok) {
        const data = await res.json();
        const comp = data?.regeocode?.addressComponent;
        if (comp) {
          document.getElementById('fCountry').value = '中国';
          const city = (Array.isArray(comp.city) ? comp.province : comp.city) || comp.province || '深圳';
          document.getElementById('fCity').value = String(city).replace(/市$/, '');
          document.getElementById('fAddress').value = data.regeocode.formatted_address || '';
          updateMatchedSummary();
          return;
        }
      }
    }
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`);
    if (res.ok) {
      const data = await res.json();
      const props = data?.features?.[0]?.properties;
      if (props) {
        if (props.country) document.getElementById('fCountry').value = props.country;
        if (props.city || props.state) document.getElementById('fCity').value = props.city || props.state;
        const addr = [props.district, props.street, props.name].filter(Boolean).join(' ');
        if (addr) document.getElementById('fAddress').value = addr;
      }
    }
  } catch (e) {}
  updateMatchedSummary();
}

// =============================================================================
// DATA LAYER (Supabase Cloud + Local Fallback)
// =============================================================================
async function loadPlaces() {
  if (sb) {
    const { data, error } = await sb
      .from('places')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      showToast('读取云端数据失败：' + error.message);
      state.allPlaces = [];
      syncRegionPlaces();
      renderAll();
      return;
    }
    state.allPlaces = data || [];
  } else {
    try {
      const raw = localStorage.getItem('foodprint_local_places');
      state.allPlaces = raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(DEMO_PLACES));
    } catch (e) {
      state.allPlaces = JSON.parse(JSON.stringify(DEMO_PLACES));
    }
  }
  syncRegionPlaces();
  renderAll();
  if (state.places.length > 0) {
    flyToSelectedCity(false);
  }
}

async function createPlace(payload) {
  if (sb) {
    const { data, error } = await sb.from('places').insert([payload]).select().single();
    if (error) throw error;
    state.allPlaces.unshift(data);
    syncRegionPlaces();
    return data;
  } else {
    const localItem = { id: 'local_' + Date.now(), created_at: new Date().toISOString(), ...payload };
    state.allPlaces.unshift(localItem);
    syncRegionPlaces();
    try { localStorage.setItem('foodprint_local_places', JSON.stringify(state.allPlaces)); } catch (e) {}
    return localItem;
  }
}

async function updatePlaceById(id, payload) {
  if (sb) {
    const { data, error } = await sb.from('places').update(payload).eq('id', id).select().single();
    if (error) throw error;
    state.allPlaces = state.allPlaces.map(p => (p.id === id ? data : p));
    syncRegionPlaces();
    return data;
  } else {
    let updated = null;
    state.allPlaces = state.allPlaces.map(p => {
      if (p.id === id) {
        updated = { ...p, ...payload };
        return updated;
      }
      return p;
    });
    syncRegionPlaces();
    try { localStorage.setItem('foodprint_local_places', JSON.stringify(state.allPlaces)); } catch (e) {}
    return updated;
  }
}

async function deletePlaceById(id) {
  if (sb) {
    const { error } = await sb.from('places').delete().eq('id', id);
    if (error) throw error;
    state.allPlaces = state.allPlaces.filter(p => p.id !== id);
    syncRegionPlaces();
  } else {
    state.allPlaces = state.allPlaces.filter(p => p.id !== id);
    syncRegionPlaces();
    try { localStorage.setItem('foodprint_local_places', JSON.stringify(state.allPlaces)); } catch (e) {}
  }
}

// =============================================================================
// UTILITIES & FILTERING
// =============================================================================
function getFilteredPlaces() {
  const q = state.searchQuery.trim().toLowerCase();
  const list = state.places.filter(p => {
    if (state.selectedCity !== 'all' && p.city !== state.selectedCity) return false;
    if (state.selectedCategory !== 'all' && p.category !== state.selectedCategory) return false;
    if (q) {
      const hay = [p.name, p.city, p.country, p.address, p.review, p.notes, ...(p.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sortBy === 'rating') {
    list.sort((a, b) => (b.rating1 + b.rating2) - (a.rating1 + a.rating2));
  } else if (state.sortBy === 'city') {
    list.sort((a, b) => (a.city || '').localeCompare(b.city || '', 'zh-CN'));
  } else {
    list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }
  return list;
}

function getRatingLabels(cat) {
  return cat === 'attraction' ? ['体验', '氛围'] : ['出品', '环境'];
}

function getDetailTitleSizeClass(name) {
  const len = String(name || '').length;
  if (len > 22) return 'text-lg leading-snug';
  if (len > 14) return 'text-xl leading-snug';
  return 'text-2xl leading-snug';
}

function renderStarsHTML(count, max = 3) {
  let html = '<span class="inline-flex items-center gap-0.5">';
  for (let i = 1; i <= max; i++) {
    const filled = i <= count;
    html += `<svg class="w-3.5 h-3.5 ${filled ? 'text-gold fill-gold' : 'text-ink/15 fill-ink/10'}" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`;
  }
  html += '</span>';
  return html;
}

function escapeHTML(str) {
  return String(str || '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('opacity-0', '-translate-y-2');
  el.classList.add('opacity-100', 'translate-y-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('opacity-0', '-translate-y-2');
    el.classList.remove('opacity-100', 'translate-y-0');
  }, 2600);
}

// =============================================================================
// RENDERING
// =============================================================================
function syncOwnerControls() {
  const editable = canEdit();
  document.querySelectorAll('.owner-only').forEach(el => {
    el.classList.toggle('hidden', !editable);
  });
}

function renderOtherRegionBadges() {
  const otherCount = state.allPlaces.length - state.places.length;
  ['otherRegionCountDesktop', 'otherRegionCountMobile'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = otherCount;
    el.classList.toggle('hidden', otherCount <= 0);
  });
}

function renderCategoryPills() {
  const container = document.getElementById('categoryPills');
  container.innerHTML = Object.entries(CATEGORIES).map(([key, meta]) => {
    const active = state.selectedCategory === key;
    return `
      <button data-cat-filter="${key}" class="shrink-0 px-3.5 py-2 rounded-full text-xs font-medium transition flex items-center gap-1.5 ${
        active ? 'bg-ink text-white shadow-md' : 'glass-panel text-ink hover:bg-white'
      }">
        <span class="text-xs leading-none">${meta.emoji}</span>
        <span>${meta.label}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('[data-cat-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.getAttribute('data-cat-filter');
      renderAll();
    });
  });
}

function renderCityDropdown() {
  const counts = {};
  const cityMeta = {};
  state.places.forEach(p => {
    const cityKey = p.city || '未标注城市';
    counts[cityKey] = (counts[cityKey] || 0) + 1;
    if (!cityMeta[cityKey]) cityMeta[cityKey] = { country: p.country || (IS_OVERSEAS ? '海外' : '中国') };
  });

  const allLabel = IS_OVERSEAS ? '海外' : '国内';
  document.getElementById('cityDropdownLabel').textContent =
    state.selectedCity === 'all' ? `${allLabel} (${state.places.length})` : `${state.selectedCity} (${counts[state.selectedCity] || 0})`;

  const listEl = document.getElementById('cityDropdownList');
  let html = `
    <button data-city-pick="all" class="w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition ${
      state.selectedCity === 'all' ? 'bg-ink text-white font-medium' : 'hover:bg-paper text-ink'
    }">
      <span>${IS_OVERSEAS ? '🌍 全部海外城市' : '📍 全部国内城市'}</span>
      <span class="opacity-70 font-mono text-[11px]">${state.places.length}</span>
    </button>
  `;

  Object.keys(counts).forEach(city => {
    const active = state.selectedCity === city;
    html += `
      <button data-city-pick="${escapeHTML(city)}" class="w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition ${
        active ? 'bg-ink text-white font-medium' : 'hover:bg-paper text-ink'
      }">
        <span>${IS_OVERSEAS ? `${escapeHTML(cityMeta[city].country)} · ` : ''}<strong>${escapeHTML(city)}</strong></span>
        <span class="opacity-70 font-mono text-[11px]">${counts[city]}</span>
      </button>
    `;
  });
  listEl.innerHTML = html;

  listEl.querySelectorAll('[data-city-pick]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedCity = btn.getAttribute('data-city-pick');
      document.getElementById('cityDropdownMenu').classList.add('hidden');
      renderAll();
      flyToSelectedCity(true);
    });
  });
}

function flyToSelectedCity(animate = true) {
  const filtered = getFilteredPlaces();
  if (filtered.length === 0) return;
  const padTL = window.innerWidth >= 1024 ? [410, 90] : [50, 90];
  const padBR = [60, 60];
  if (filtered.length === 1) {
    const target = toDisplayLatLng(filtered[0].lat, filtered[0].lng);
    if (animate) map.flyTo(target, 14, { duration: 0.9 });
    else map.setView(target, 14);
  } else {
    const bounds = L.latLngBounds(filtered.map(p => toDisplayLatLng(p.lat, p.lng)));
    if (animate) {
      map.flyToBounds(bounds, { paddingTopLeft: padTL, paddingBottomRight: padBR, maxZoom: 13, duration: 0.9 });
    } else {
      map.fitBounds(bounds, { paddingTopLeft: padTL, paddingBottomRight: padBR, maxZoom: 13 });
    }
  }
}

function renderMarkers() {
  markersLayer.clearLayers();
  getFilteredPlaces().forEach(p => {
    const cat = CATEGORIES[p.category] || CATEGORIES.restaurant;
    const isSelected = state.selectedPlaceId === p.id;
    const iconHtml = `
      <div style="position:relative; display:flex; flex-direction:column; align-items:center;">
        <div class="fp-pin ${isSelected ? 'is-selected' : ''}" style="background:${cat.color};">
          <span class="fp-pin-inner">${cat.emoji}</span>
        </div>
        <div class="fp-pin-label">${escapeHTML(p.name.length > 10 ? p.name.slice(0, 10) + '…' : p.name)}</div>
      </div>
    `;
    const marker = L.marker(toDisplayLatLng(p.lat, p.lng), {
      icon: L.divIcon({ className: 'fp-pin-wrapper', html: iconHtml, iconSize: [36, 36], iconAnchor: [18, 36] })
    });
    marker.on('click', () => selectPlace(p.id, true));
    marker.addTo(markersLayer);
  });
}

function renderSidePanel() {
  const sidePanel = document.getElementById('sidePanel');
  const searchWrap = document.getElementById('searchBarWrap');
  const contentEl = document.getElementById('panelContent');
  const isDesktop = window.innerWidth >= 1024;

  const catWrap = document.getElementById('categoryBarWrap');
  if (!isDesktop) {
    if (state.activeTab === 'map') {
      sidePanel.classList.add('hidden');
      document.getElementById('mobileMapControls').classList.remove('hidden');
      if (catWrap) catWrap.classList.remove('hidden');
    } else {
      sidePanel.classList.remove('hidden');
      sidePanel.classList.add('flex');
      document.getElementById('mobileMapControls').classList.add('hidden');
      const isProf = state.activeTab === 'profile';
      if (catWrap) catWrap.classList.toggle('hidden', isProf);
      sidePanel.classList.toggle('top-16', isProf);
      sidePanel.classList.toggle('top-28', !isProf);
    }
  } else {
    sidePanel.classList.remove('hidden');
    sidePanel.classList.add('flex');
    if (catWrap) catWrap.classList.remove('hidden');
  }

  document.querySelectorAll('.desktop-tab').forEach(btn => {
    const active = btn.getAttribute('data-tab') === state.activeTab;
    btn.classList.toggle('bg-white', active);
    btn.classList.toggle('text-ink', active);
    btn.classList.toggle('shadow-sm', active);
    btn.classList.toggle('text-stone', !active);
  });
  document.querySelectorAll('.mobile-tab').forEach(btn => {
    const active = btn.getAttribute('data-tab') === state.activeTab;
    btn.classList.toggle('bg-ink', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('text-stone', !active);
  });

  if (state.activeTab === 'profile') {
    searchWrap.classList.add('hidden');
    renderProfileContent(contentEl);
    if (window.lucide) lucide.createIcons();
    return;
  }

  searchWrap.classList.remove('hidden');
  const list = getFilteredPlaces();
  document.getElementById('resultCount').textContent = list.length;

  if (list.length === 0) {
    contentEl.innerHTML = `
      <div class="py-16 text-center space-y-2.5">
        <div class="text-3xl opacity-45">${IS_OVERSEAS ? '🌍' : '🗺️'}</div>
        <p class="text-sm font-medium text-ink">当前筛选下还没有${IS_OVERSEAS ? '海外' : '国内'}足迹</p>
        <p class="text-xs text-stone">${canEdit() ? '点击「新增足迹」记录你的第一家好店' : '试试切换城市或分类筛选'}</p>
      </div>
    `;
    return;
  }

  contentEl.innerHTML = list.map(p => {
    const cat = CATEGORIES[p.category] || CATEGORIES.restaurant;
    const [l1, l2] = getRatingLabels(p.category);
    const active = state.selectedPlaceId === p.id;
    return `
      <article data-card-id="${p.id}" class="group relative cursor-pointer bg-white rounded-[20px] pl-4 pr-4 py-3.5 border transition-all duration-200 overflow-hidden hover:shadow-md ${
        active ? 'border-ink ring-1 ring-ink shadow-md' : 'border-ink/7 hover:border-ink/20'
      }">
        <span class="absolute left-0 top-3.5 bottom-3.5 w-[3.5px] rounded-r-full" style="background:${cat.color};"></span>
        <div class="flex items-center justify-between gap-2">
          <span class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0" style="background:${cat.softBg}; color:${cat.color};">
            <span>${cat.emoji}</span>
            <span>${cat.label}</span>
          </span>
          <span class="text-[10px] text-stone tracking-wide truncate">${escapeHTML([p.country, p.city, formatDisplayPrice(p.price, p.category)].filter(Boolean).join(' · '))}</span>
        </div>
        <h3 class="font-serif text-[15px] font-semibold text-ink tracking-tight mt-2 group-hover:text-terracotta transition leading-snug break-words [overflow-wrap:anywhere] line-clamp-2">${escapeHTML(p.name)}</h3>
        <p class="text-xs text-stone/95 line-clamp-2 mt-1 leading-relaxed break-words">${escapeHTML(p.review || p.address)}</p>
        ${p.tags && p.tags.length ? `
          <div class="flex flex-wrap gap-1.5 mt-2.5">
            ${p.tags.slice(0, 3).map(t => `<span class="text-[10px] text-ink/70 bg-paper px-2 py-0.5 rounded-md border border-ink/5">${escapeHTML(t)}</span>`).join('')}
          </div>
        ` : ''}
        <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-ink/5 text-[10px] text-stone">
          <div class="flex items-center gap-3.5">
            <span class="inline-flex items-center gap-1">${l1} ${renderStarsHTML(p.rating1)}</span>
            <span class="inline-flex items-center gap-1">${l2} ${renderStarsHTML(p.rating2)}</span>
          </div>
          <span class="text-[10px] text-stone/70 group-hover:text-ink transition">查看详情 →</span>
        </div>
      </article>
    `;
  }).join('');

  contentEl.querySelectorAll('[data-card-id]').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-card-id');
      if (window.innerWidth < 1024) state.activeTab = 'map';
      selectPlace(id, true);
    });
  });
}

function renderProfileContent(container) {
  const cnCount = state.allPlaces.filter(p => isDomesticPlace(p)).length;
  const overseasCount = state.allPlaces.length - cnCount;
  const countries = new Set(state.places.map(p => p.country)).size;
  const cities = new Set(state.places.map(p => p.city)).size;
  const total = state.places.length;
  const topRated = state.places.filter(p => p.rating1 === 3 && p.rating2 === 3).length;
  const catCounts = ['restaurant', 'cafe', 'bar', 'attraction'].map(k => ({
    key: k,
    ...CATEGORIES[k],
    count: state.places.filter(p => p.category === k).length
  }));

  const otherHref = IS_OVERSEAS ? './index.html' : './overseas.html';
  const otherTitle = IS_OVERSEAS ? '前往国内版地图' : '前往海外版地图';
  const otherDesc = IS_OVERSEAS
    ? `高德极简底图 · 共收录 ${cnCount} 处国内足迹`
    : `全球原生 WGS-84 底图 · 共收录 ${overseasCount} 处海外足迹`;

  let authSection = '';
  if (!HAS_SUPABASE) {
    authSection = `
      <div class="bg-amber-50/80 rounded-[22px] p-4 border border-amber-900/10 space-y-1.5">
        <div class="text-xs font-semibold text-amber-950">本地演示模式</div>
        <p class="text-[11px] text-amber-900/80 leading-relaxed">尚未在 <code class="font-mono bg-white/70 px-1 rounded">config.js</code> 中填入 Supabase 配置，当前数据仅保存在本机浏览器。</p>
      </div>
    `;
  } else if (state.user) {
    authSection = `
      <div class="bg-white rounded-[22px] p-4 border border-ink/6 space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs font-semibold text-ink">已登录 · 管理模式</div>
            <div class="text-[11px] text-stone mt-0.5">${escapeHTML(state.user.email)}</div>
          </div>
          <span class="text-[10px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium">国内/海外共用</span>
        </div>
        <button id="logoutBtn" class="w-full py-2 rounded-xl bg-paper hover:bg-ink hover:text-white text-xs font-medium text-ink transition">退出登录（切回只读浏览）</button>
      </div>
    `;
  } else {
    authSection = `
      <div class="bg-white rounded-[22px] p-4 border border-ink/6 space-y-3">
        <div>
          <div class="text-xs font-semibold text-ink">馆主登录（开启录入与编辑权限）</div>
          <p class="text-[11px] text-stone mt-0.5">一次登录，国内版与海外版共用管理权限。</p>
        </div>
        <form id="loginForm" class="space-y-2">
          <input id="loginEmail" type="email" required placeholder="Supabase 账号邮箱" class="w-full bg-paper border border-ink/10 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none" />
          <input id="loginPassword" type="password" required placeholder="密码" class="w-full bg-paper border border-ink/10 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none" />
          <button type="submit" class="w-full py-2.5 rounded-xl bg-ink hover:bg-zinc-800 text-white text-xs font-medium transition">登录管理</button>
        </form>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="space-y-4 pb-4">
      <div class="bg-ink text-white rounded-[24px] p-5 space-y-4 shadow-lg">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-[10px] uppercase tracking-[0.22em] text-white/55">${IS_OVERSEAS ? 'OVERSEAS ATLAS' : 'DOMESTIC ATLAS'}</p>
            <h3 class="font-serif text-xl font-semibold mt-0.5">${IS_OVERSEAS ? '我的海外足迹档案' : '我的国内足迹档案'}</h3>
          </div>
          <span class="text-2xl opacity-90">${IS_OVERSEAS ? '🌍' : '🐾'}</span>
        </div>
        <div class="grid ${IS_OVERSEAS ? 'grid-cols-4' : 'grid-cols-3'} gap-2 pt-2 border-t border-white/10">
          ${IS_OVERSEAS ? `<div><div class="font-serif text-2xl font-semibold">${countries}</div><div class="text-[10px] text-white/60">国家</div></div>` : ''}
          <div><div class="font-serif text-2xl font-semibold">${cities}</div><div class="text-[10px] text-white/60">城市</div></div>
          <div><div class="font-serif text-2xl font-semibold">${total}</div><div class="text-[10px] text-white/60">本版收录</div></div>
          <div><div class="font-serif text-2xl font-semibold text-gold">${topRated}</div><div class="text-[10px] text-white/60">双三星</div></div>
        </div>
      </div>

      <a href="${otherHref}" class="block bg-white hover:bg-paper/70 rounded-[22px] p-4 border border-ink/8 transition group">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-ink flex items-center gap-1.5">
              <span>${IS_OVERSEAS ? '🗺️' : '🌍'}</span>
              <span>${otherTitle}</span>
            </div>
            <p class="text-[11px] text-stone mt-0.5">${otherDesc}</p>
          </div>
          <i data-lucide="arrow-up-right" class="w-4 h-4 text-stone group-hover:text-terracotta transition shrink-0"></i>
        </div>
      </a>

      ${authSection}

      <div class="bg-white rounded-[22px] p-4 border border-ink/6 space-y-3">
        <div class="text-xs font-semibold text-ink">四大分类分布（${IS_OVERSEAS ? '海外' : '国内'}）</div>
        <div class="grid grid-cols-2 gap-2.5">
          ${catCounts.map(c => `
            <div class="rounded-2xl p-3 flex items-center justify-between" style="background:${c.softBg};">
              <div class="flex items-center gap-2">
                <span class="text-base">${c.emoji}</span>
                <span class="text-xs font-medium text-ink">${c.label}</span>
              </div>
              <span class="font-serif text-base font-semibold" style="color:${c.color};">${c.count}</span>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="bg-white rounded-[22px] p-4 border border-ink/6 space-y-2.5">
        <div class="flex items-center justify-between">
          <div class="text-xs font-semibold text-ink">全量数据备份</div>
          <span class="text-[10px] text-stone">共 ${state.allPlaces.length} 处（国内 + 海外）</span>
        </div>
        <button id="exportJsonBtn" class="w-full py-2.5 px-3 rounded-xl bg-paper hover:bg-ink hover:text-white text-ink text-xs font-medium transition flex items-center justify-center gap-1.5">
          <i data-lucide="download" class="w-3.5 h-3.5"></i> 导出全部足迹 JSON 备份
        </button>
      </div>
    </div>
  `;

  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginPassword').value;
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        showToast('登录失败：' + error.message);
        return;
      }
      state.user = data.user;
      renderAll();
      showToast('登录成功，已开启新增与编辑权限');
    });
  }

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await sb.auth.signOut();
      state.user = null;
      renderAll();
      showToast('已退出登录');
    });
  }

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.allPlaces, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `foodprint-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出全量 JSON 备份文件');
  });
}

// =============================================================================
// PLACE DETAIL SHEET
// =============================================================================
function selectPlace(id, panMap = false) {
  state.selectedPlaceId = id;
  state.pendingDeleteId = null;
  const place = state.places.find(p => p.id === id);
  if (!place) return;
  renderMarkers();
  renderSidePanel();
  renderDetailSheet(place);
  if (panMap) {
    map.flyTo(toDisplayLatLng(place.lat, place.lng), Math.max(map.getZoom(), 14), { duration: 0.75 });
  }
}

function renderDetailSheet(p) {
  const sheet = document.getElementById('detailSheet');
  const cat = CATEGORIES[p.category] || CATEGORIES.restaurant;
  const [l1, l2] = getRatingLabels(p.category);
  const inCN = !IS_OVERSEAS && isInChina(p.lat, p.lng);
  const gcj = wgs84ToGcj02(p.lat, p.lng);
  const navUrl = inCN
    ? `https://uri.amap.com/marker?position=${gcj.lng.toFixed(6)},${gcj.lat.toFixed(6)}&name=${encodeURIComponent(p.name)}`
    : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  const navLabel = inCN ? '高德地图导航（已自动纠偏）' : 'Google Maps 导航';
  const titleSizeClass = getDetailTitleSizeClass(p.name);
  const { openHours, remark } = parsePlaceNotes(p.notes);

  sheet.innerHTML = `
    <div class="relative px-6 pt-6 pb-5 border-b border-ink/6 shrink-0" style="background: linear-gradient(180deg, ${cat.tint} 0%, #FFFFFF 100%);">
      <div class="flex items-center justify-between gap-3">
        <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-white shadow-sm border border-ink/6" style="color:${cat.color};">
          <span>${cat.emoji}</span>
          <span>${cat.label}</span>
        </span>
        <div class="flex items-center gap-2 shrink-0">
          ${canEdit() ? `
            <button id="editPlaceBtn" class="h-8 px-3 rounded-full bg-white/85 hover:bg-white border border-ink/8 text-xs font-medium text-ink hover:text-terracotta flex items-center gap-1 transition">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
              <span>编辑</span>
            </button>
          ` : ''}
          <button id="closeDetailBtn" class="w-8 h-8 rounded-full bg-white/80 hover:bg-white border border-ink/8 text-stone hover:text-ink flex items-center justify-center transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
      <div class="mt-4 space-y-1.5 min-w-0">
        <p class="text-[11px] font-medium tracking-wider uppercase text-stone">${escapeHTML([p.country, p.city, formatDisplayPrice(p.price, p.category)].filter(Boolean).join(' · '))}</p>
        <h2 class="font-serif ${titleSizeClass} font-semibold text-ink tracking-tight break-words [overflow-wrap:anywhere]">${escapeHTML(p.name)}</h2>
      </div>
      <div class="grid grid-cols-2 gap-2.5 mt-4">
        <div class="bg-white/90 rounded-2xl px-3.5 py-2.5 border border-ink/6 flex items-center justify-between">
          <span class="text-xs text-stone font-medium">${l1}</span>
          ${renderStarsHTML(p.rating1)}
        </div>
        <div class="bg-white/90 rounded-2xl px-3.5 py-2.5 border border-ink/6 flex items-center justify-between">
          <span class="text-xs text-stone font-medium">${l2}</span>
          ${renderStarsHTML(p.rating2)}
        </div>
      </div>
    </div>

    <div class="flex-1 overflow-y-auto no-scrollbar p-6 space-y-5 bg-white/60">
      <div class="bg-paper rounded-2xl p-3.5 border border-ink/6 space-y-2.5">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs font-medium text-ink break-words">${escapeHTML(p.address || `${p.country} ${p.city}`)}</div>
            <div class="text-[10px] text-stone font-mono mt-0.5">${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}</div>
          </div>
          <a href="${navUrl}" target="_blank" rel="noopener noreferrer" class="shrink-0 bg-ink hover:bg-zinc-800 text-white text-[11px] font-medium px-3.5 py-2 rounded-full flex items-center gap-1.5 transition">
            <i data-lucide="navigation" class="w-3 h-3"></i> 导航
          </a>
        </div>
        ${openHours ? `
          <div class="pt-2.5 border-t border-ink/6 flex items-start gap-2 text-xs text-ink/85">
            <i data-lucide="clock" class="w-3.5 h-3.5 text-stone shrink-0 mt-0.5"></i>
            <span class="leading-relaxed break-words">${escapeHTML(openHours)}</span>
          </div>
        ` : ''}
      </div>

      ${p.tags && p.tags.length ? `
        <div class="flex flex-wrap gap-1.5">
          ${p.tags.map(t => `<span class="text-[11px] px-2.5 py-1 rounded-full bg-white text-ink/85 border border-ink/8"># ${escapeHTML(t)}</span>`).join('')}
        </div>
      ` : ''}

      <div class="space-y-2">
        <div class="text-[11px] text-stone font-semibold uppercase tracking-widest">我的心得</div>
        <p class="text-[13px] text-ink/90 leading-7 bg-white rounded-2xl p-4 border border-ink/6 break-words whitespace-pre-line">${escapeHTML(p.review || '暂无详细心得')}</p>
      </div>

      ${remark ? `
        <div class="bg-amber-50/75 border border-amber-900/10 rounded-2xl p-3.5 flex gap-2.5 text-xs text-amber-950/85">
          <i data-lucide="info" class="w-4 h-4 text-amber-700 shrink-0 mt-0.5"></i>
          <span class="leading-relaxed break-words whitespace-pre-line">${escapeHTML(remark)}</span>
        </div>
      ` : ''}

      <div class="pt-3 border-t border-ink/6 flex items-center justify-between text-[11px] text-stone">
        <span>${navLabel}</span>
        ${canEdit() ? (
          state.pendingDeleteId === p.id
            ? `<div class="flex items-center gap-2.5">
                 <button id="confirmDeleteBtn" class="text-red-600 font-semibold hover:underline">确认删除</button>
                 <button id="cancelDeleteBtn" class="text-stone hover:text-ink">取消</button>
               </div>`
            : `<button id="askDeleteBtn" class="text-stone hover:text-red-600 transition">删除足迹</button>`
        ) : ''}
      </div>
    </div>
  `;

  sheet.classList.remove('translate-y-[120%]', 'lg:translate-x-[120%]', 'opacity-0', 'pointer-events-none');
  sheet.classList.add('translate-y-0', 'lg:translate-x-0', 'opacity-100', 'pointer-events-auto');

  document.getElementById('closeDetailBtn').addEventListener('click', closeDetailSheet);
  const editBtn = document.getElementById('editPlaceBtn');
  if (editBtn) editBtn.addEventListener('click', () => openEditModal(p));

  const askDel = document.getElementById('askDeleteBtn');
  if (askDel) askDel.addEventListener('click', () => { state.pendingDeleteId = p.id; renderDetailSheet(p); });
  const confDel = document.getElementById('confirmDeleteBtn');
  if (confDel) {
    confDel.addEventListener('click', async () => {
      try {
        await deletePlaceById(p.id);
        closeDetailSheet();
        renderAll();
        showToast('已删除该足迹');
      } catch (err) {
        showToast('删除失败：' + err.message);
      }
    });
  }
  const cancDel = document.getElementById('cancelDeleteBtn');
  if (cancDel) cancDel.addEventListener('click', () => { state.pendingDeleteId = null; renderDetailSheet(p); });
  if (window.lucide) lucide.createIcons();
}

function closeDetailSheet() {
  state.selectedPlaceId = null;
  state.pendingDeleteId = null;
  const sheet = document.getElementById('detailSheet');
  sheet.classList.add('translate-y-[120%]', 'lg:translate-x-[120%]', 'opacity-0', 'pointer-events-none');
  sheet.classList.remove('translate-y-0', 'lg:translate-x-0', 'opacity-100', 'pointer-events-auto');
  renderMarkers();
  renderSidePanel();
}

// =============================================================================
// ADD / EDIT MODAL + REGION-SPECIFIC POI SEARCH (WITH AMAP BUSINESS SYNC)
// =============================================================================
function updateMatchedSummary() {
  const c = document.getElementById('fCountry').value.trim() || (IS_OVERSEAS ? '海外' : '中国');
  const city = document.getElementById('fCity').value.trim() || (IS_OVERSEAS ? '待匹配城市' : '深圳');
  const addr = document.getElementById('fAddress').value.trim();
  document.getElementById('matchedLocSummary').textContent = addr
    ? `${c} · ${city} · ${addr}`
    : `${c} · ${city} (${state.formLat.toFixed(3)}, ${state.formLng.toFixed(3)})`;
}

function openAddModal() {
  state.editingPlaceId = null;
  document.getElementById('addPlaceForm').reset();
  document.getElementById('poiSearchInput').value = '';
  document.getElementById('customTagInput').value = '';
  document.getElementById('fPrice').value = '';
  document.getElementById('fOpenHours').value = '';
  document.getElementById('manualLocBox').classList.add('hidden');

  state.formCat = 'restaurant';
  state.formRating1 = 3;
  state.formRating2 = 3;
  state.formTags = [];

  const center = map.getCenter();
  if (!state.pickingLocation) {
    let lat = center.lat, lng = center.lng;
    if (!IS_OVERSEAS && isInChina(lat, lng)) {
      const wgs = gcj02ToWgs84(lat, lng);
      lat = wgs.lat; lng = wgs.lng;
    }
    state.formLat = Number(lat.toFixed(5));
    state.formLng = Number(lng.toFixed(5));
  }

  document.getElementById('fCountry').value = IS_OVERSEAS ? '' : '中国';
  document.getElementById('fCity').value = state.selectedCity !== 'all' ? state.selectedCity : (IS_OVERSEAS ? '' : '深圳');
  document.getElementById('fAddress').value = '';
  document.getElementById('fCoordDisplay').textContent = `${state.formLat}, ${state.formLng}`;

  document.getElementById('addModalTitle').textContent = IS_OVERSEAS ? '新增海外足迹' : '新增国内足迹';
  document.getElementById('addModalSub').textContent = IS_OVERSEAS ? (HAS_GOOGLE_MAPS ? 'Google Maps 搜店 · 也支持粘贴坐标与链接' : '支持搜店、粘贴经纬度 / Google 完整链接') : '高德自动匹配位置、人均与营业时间';
  document.getElementById('submitPlaceBtn').textContent = IS_OVERSEAS ? '保存海外足迹' : '保存足迹';

  document.getElementById('poiResults').classList.add('hidden');
  updateMatchedSummary();
  syncAddFormUI();
  document.getElementById('addModalOverlay').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function openEditModal(place) {
  state.editingPlaceId = place.id;
  document.getElementById('poiSearchInput').value = '';
  document.getElementById('customTagInput').value = '';
  document.getElementById('poiResults').classList.add('hidden');
  document.getElementById('manualLocBox').classList.add('hidden');

  const { openHours, remark } = parsePlaceNotes(place.notes);
  document.getElementById('fName').value = place.name || '';
  document.getElementById('fCountry').value = place.country || (IS_OVERSEAS ? '' : '中国');
  document.getElementById('fCity').value = place.city || '';
  document.getElementById('fAddress').value = place.address || '';
  document.getElementById('fReview').value = place.review || '';
  document.getElementById('fPrice').value = place.price || '';
  document.getElementById('fOpenHours').value = openHours;
  document.getElementById('fNotes').value = remark;

  state.formCat = place.category || 'restaurant';
  state.formRating1 = Number(place.rating1) || 3;
  state.formRating2 = Number(place.rating2) || 3;
  state.formLat = Number(place.lat);
  state.formLng = Number(place.lng);
  state.formTags = Array.isArray(place.tags) ? [...place.tags] : [];

  document.getElementById('fCoordDisplay').textContent = `${state.formLat}, ${state.formLng}`;
  document.getElementById('addModalTitle').textContent = '编辑足迹';
  document.getElementById('addModalSub').textContent = '修改店名、位置、营业时间、评分或心得';
  document.getElementById('submitPlaceBtn').textContent = '保存修改';

  updateMatchedSummary();
  syncAddFormUI();
  document.getElementById('addModalOverlay').classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeAddModal() {
  state.editingPlaceId = null;
  document.getElementById('addModalOverlay').classList.add('hidden');
}

function enterPickMode() {
  state.pickingLocation = true;
  document.getElementById('addModalOverlay').classList.add('hidden');
  document.getElementById('pickBanner').classList.remove('hidden');
  document.getElementById('map').style.cursor = 'crosshair';
}

function exitPickMode(reopenModal = false) {
  state.pickingLocation = false;
  document.getElementById('pickBanner').classList.add('hidden');
  document.getElementById('map').style.cursor = '';
  if (reopenModal) document.getElementById('addModalOverlay').classList.remove('hidden');
}

async function searchAmapPois(q) {
  const cityHint = state.selectedCity !== 'all' ? `&region=${encodeURIComponent(state.selectedCity)}` : '';
  // Try AMap POI v5 first (returns rich business.opentime_week / opentime_today / cost)
  try {
    const v5Url = `https://restapi.amap.com/v5/place/text?key=${encodeURIComponent(CFG.AMAP_WEB_KEY)}&keywords=${encodeURIComponent(q)}${cityHint}&show_fields=business&page_size=6`;
    const res = await fetch(v5Url);
    if (res.ok) {
      const data = await res.json();
      if (data.status === '1' && Array.isArray(data.pois) && data.pois.length > 0) {
        return data.pois.filter(p => p.location).map(p => {
          const [lngStr, latStr] = p.location.split(',');
          const wgs = gcj02ToWgs84(Number(latStr), Number(lngStr));
          const cityName = cleanAmapStr(p.cityname) || cleanAmapStr(p.pname);
          const biz = p.business || {};
          const costStr = cleanAmapStr(biz.cost);
          const openHours = cleanAmapStr(biz.opentime_week) || cleanAmapStr(biz.opentime_today);
          return {
            name: cleanAmapStr(p.name),
            country: '中国',
            city: cityName.replace(/市$/, ''),
            address: `${cleanAmapStr(p.adname)}${cleanAmapStr(p.address)}`.trim(),
            lat: Number(wgs.lat.toFixed(5)),
            lng: Number(wgs.lng.toFixed(5)),
            exactPrice: formatAmapCost(costStr),
            openHours
          };
        });
      }
    }
  } catch (e) {}

  // Fallback to AMap POI v3 with extensions=all
  const cityHintV3 = state.selectedCity !== 'all' ? `&city=${encodeURIComponent(state.selectedCity)}` : '';
  const v3Url = `https://restapi.amap.com/v3/place/text?key=${encodeURIComponent(CFG.AMAP_WEB_KEY)}&keywords=${encodeURIComponent(q)}${cityHintV3}&extensions=all&offset=6`;
  const res = await fetch(v3Url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.pois || []).filter(p => p.location).map(p => {
    const [lngStr, latStr] = p.location.split(',');
    const wgs = gcj02ToWgs84(Number(latStr), Number(lngStr));
    const cityName = (Array.isArray(p.cityname) ? p.pname : p.cityname) || p.pname || '';
    const ext = p.biz_ext || {};
    const costStr = cleanAmapStr(ext.cost);
    const openHours = cleanAmapStr(ext.opentime2) || cleanAmapStr(ext.open_time);
    return {
      name: cleanAmapStr(p.name),
      country: '中国',
      city: String(cityName).replace(/市$/, ''),
      address: `${cleanAmapStr(p.adname)}${cleanAmapStr(p.address)}`.trim(),
      lat: Number(wgs.lat.toFixed(5)),
      lng: Number(wgs.lng.toFixed(5)),
      exactPrice: formatAmapCost(costStr),
      openHours
    };
  });
}

function parseLocationInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;

  // Detect Google Maps short links that browsers cannot expand due to CORS
  if (/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(s)) {
    return { type: 'short_link' };
  }

  // 1. Direct lat, lng coordinates (e.g. "35.66515, 139.71252" or "35.66515，139.71252")
  const coordMatch = s.match(/^\(?(-?\d{1,2}(?:\.\d+)?)\s*[,，\s]+\s*(-?\d{1,3}(?:\.\d+)?)\)?$/);
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1]);
    const lng = parseFloat(coordMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { type: 'coords', lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), name: '' };
    }
  }

  // 2. Google Maps full URL (prioritize exact pin !3dLAT!4dLNG, fallback to @LAT,LNG or ?q=LAT,LNG)
  if (/https?:\/\//i.test(s) || /google\.[^/\s]+\/maps/i.test(s)) {
    let lat = null, lng = null, name = '';
    const pinMatch = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    const atMatch = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    const qMatch = s.match(/[?&](?:q|query|ll)=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    const m = pinMatch || atMatch || qMatch;
    if (m) {
      lat = parseFloat(m[1]);
      lng = parseFloat(m[2]);
    }
    const placeMatch = s.match(/\/maps\/place\/([^/@?]+)/i);
    if (placeMatch) {
      try {
        name = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      } catch (e) {}
    }
    if (lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { type: 'url', lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), name };
    }
  }

  return null;
}

async function searchGooglePlaces(q) {
  if (!HAS_GOOGLE_MAPS) return [];
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': CFG.GOOGLE_MAPS_API_KEY,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location,places.addressComponents,places.regularOpeningHours.weekdayDescriptions,places.priceRange'
      },
      body: JSON.stringify({ textQuery: q, languageCode: 'zh-CN', pageSize: 6 })
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.places || []).filter(p => p.location).map(p => {
      const comps = Array.isArray(p.addressComponents) ? p.addressComponents : [];
      const findComp = (type) => comps.find(c => Array.isArray(c.types) && c.types.includes(type))?.longText || '';
      const country = findComp('country') || '海外';
      const city = findComp('locality') || findComp('administrative_area_level_1') || findComp('sublocality') || '';
      const weekdays = p.regularOpeningHours?.weekdayDescriptions;
      const openHours = Array.isArray(weekdays) && weekdays.length ? weekdays.join('；') : '';
      let exactPrice = '';
      const pr = p.priceRange;
      if (pr?.startPrice?.units || pr?.endPrice?.units) {
        const cur = pr.startPrice?.currencyCode || pr.endPrice?.currencyCode || '';
        const sym = ({ CNY: '¥', JPY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', TWD: 'NT$' })[cur] || (cur ? `${cur} ` : '');
        const sUnits = pr.startPrice?.units;
        const eUnits = pr.endPrice?.units;
        if (sUnits && eUnits) exactPrice = `${sym}${sUnits}-${eUnits}`;
        else if (sUnits) exactPrice = `${sym}${sUnits}`;
        else if (eUnits) exactPrice = `${sym}${eUnits}`;
      }
      return {
        name: p.displayName?.text || q,
        country,
        city,
        address: p.formattedAddress || '',
        lat: Number(Number(p.location.latitude).toFixed(5)),
        lng: Number(Number(p.location.longitude).toFixed(5)),
        exactPrice,
        openHours
      };
    });
  } catch (e) {
    return [];
  }
}

async function runPoiSearch() {
  const q = document.getElementById('poiSearchInput').value.trim();
  const box = document.getElementById('poiResults');
  if (!q) { showToast('请输入店名、经纬度或 Google Maps 完整链接'); return; }

  // Direct coordinate or Google Maps URL parsing (works on both domestic & overseas)
  const parsed = parseLocationInput(q);
  if (parsed?.type === 'short_link') {
    box.classList.remove('hidden');
    box.innerHTML = `<div class="px-3.5 py-3 text-[11px] text-stone leading-relaxed">Google Maps 短链受浏览器安全限制无法直接展开。请在 Google Maps 长按地图复制经纬度（如 <span class="font-mono text-ink">35.6651, 139.7125</span>），或在浏览器打开后复制完整链接再粘贴。</div>`;
    return;
  }
  if (parsed && (parsed.type === 'coords' || parsed.type === 'url')) {
    state.formLat = parsed.lat;
    state.formLng = parsed.lng;
    document.getElementById('fCoordDisplay').textContent = `${state.formLat}, ${state.formLng}`;
    if (parsed.name && !document.getElementById('fName').value.trim()) {
      document.getElementById('fName').value = parsed.name;
    }
    box.classList.add('hidden');
    showToast(parsed.name ? `已识别「${parsed.name}」，正在补全地址...` : '已识别坐标，正在补全地址...');
    await reverseGeocode(state.formLat, state.formLng);
    return;
  }

  box.classList.remove('hidden');
  box.innerHTML = `<div class="px-3.5 py-3 text-[11px] text-stone">正在搜索位置与营业信息...</div>`;
  let results = [];

  try {
    if (!IS_OVERSEAS && HAS_AMAP) {
      results = await searchAmapPois(q);
    } else {
      if (IS_OVERSEAS && HAS_GOOGLE_MAPS) {
        results = await searchGooglePlaces(q);
      }
      if (results.length === 0) {
        const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6`);
        if (res.ok) {
          const data = await res.json();
          results = (data.features || []).map(f => {
            const props = f.properties || {};
            const [lng, lat] = f.geometry.coordinates;
            return {
              name: props.name || q,
              country: props.country || '海外',
              city: props.city || props.state || props.county || props.country || '',
              address: [props.district, props.street, props.housenumber].filter(Boolean).join(' ') || props.city || '',
              lat: Number(lat.toFixed(5)),
              lng: Number(lng.toFixed(5)),
              exactPrice: '',
              openHours: ''
            };
          });
        }
      }
    }
  } catch (e) {}

  if (results.length === 0) {
    const tip = (!IS_OVERSEAS && !HAS_AMAP)
      ? '尚未配置高德 Key，请点击上方「地图点选」。'
      : '未找到精确结果，可粘贴 Google Maps 经纬度 / 完整链接，或点击上方「地图点选」。';
    box.innerHTML = `<div class="px-3.5 py-3 text-[11px] text-stone">${tip}</div>`;
    return;
  }

  box.innerHTML = results.map((item, idx) => {
    const bizMeta = [
      item.exactPrice ? (item.exactPrice === '免费' ? '免费' : `人均 ${item.exactPrice}`) : '',
      item.openHours ? item.openHours : ''
    ].filter(Boolean).join(' · ');

    return `
      <button type="button" data-poi-idx="${idx}" class="w-full text-left px-3.5 py-2.5 hover:bg-white transition flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-semibold text-ink truncate">${escapeHTML(item.name)}</div>
          <div class="text-[10px] text-stone truncate mt-0.5">${escapeHTML(item.country)} · ${escapeHTML(item.city)} ${item.address ? '· ' + escapeHTML(item.address) : ''}</div>
          ${bizMeta ? `<div class="text-[10px] text-terracotta/90 truncate mt-0.5">${escapeHTML(bizMeta)}</div>` : ''}
        </div>
        <span class="shrink-0 text-[10px] text-terracotta font-medium pt-0.5">选用</span>
      </button>
    `;
  }).join('');

  box.querySelectorAll('[data-poi-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = results[Number(btn.getAttribute('data-poi-idx'))];
      document.getElementById('fName').value = chosen.name;
      document.getElementById('fCountry').value = chosen.country;
      document.getElementById('fCity').value = chosen.city;
      document.getElementById('fAddress').value = chosen.address;
      state.formLat = chosen.lat;
      state.formLng = chosen.lng;
      document.getElementById('fCoordDisplay').textContent = `${state.formLat}, ${state.formLng}`;

      const syncedBits = [];
      if (chosen.exactPrice) {
        document.getElementById('fPrice').value = chosen.exactPrice;
        syncedBits.push(chosen.exactPrice === '免费' ? '免费' : `人均 ${chosen.exactPrice}`);
      }
      if (chosen.openHours) {
        document.getElementById('fOpenHours').value = chosen.openHours;
        syncedBits.push('营业时间');
      }

      syncAddFormUI();
      updateMatchedSummary();
      box.classList.add('hidden');
      showToast(syncedBits.length ? `已匹配位置并同步：${syncedBits.join('、')}` : `已匹配位置：${chosen.city || chosen.country}`);
    });
  });
}

function syncAddFormUI() {
  document.querySelectorAll('.f-cat-btn').forEach(btn => {
    const active = btn.getAttribute('data-cat') === state.formCat;
    btn.classList.toggle('bg-ink', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('border-ink', active);
    btn.classList.toggle('bg-white', !active);
    btn.classList.toggle('text-ink', !active);
    btn.classList.toggle('border-ink/10', !active);
  });

  const [l1, l2] = getRatingLabels(state.formCat);
  document.getElementById('fRatingLabel1').textContent = l1;
  document.getElementById('fRatingLabel2').textContent = l2;

  renderInteractiveStars('fStars1', state.formRating1, v => { state.formRating1 = v; syncAddFormUI(); });
  renderInteractiveStars('fStars2', state.formRating2, v => { state.formRating2 = v; syncAddFormUI(); });
  renderPresetTagsUI();
}

function renderInteractiveStars(containerId, value, onSelect) {
  const el = document.getElementById(containerId);
  el.innerHTML = [1, 2, 3].map(n => `
    <button type="button" data-star="${n}" class="star-btn p-1">
      <svg class="w-6 h-6 ${n <= value ? 'text-gold fill-gold' : 'text-ink/15 fill-ink/10'}" viewBox="0 0 24 24">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
      </svg>
    </button>
  `).join('');
  el.querySelectorAll('[data-star]').forEach(btn => {
    btn.addEventListener('click', () => onSelect(Number(btn.getAttribute('data-star'))));
  });
}

function renderPresetTagsUI() {
  const grid = document.getElementById('presetTagsGrid');
  const allTags = Array.from(new Set([...PRESET_TAGS, ...state.formTags]));
  document.getElementById('selectedTagCount').textContent = `已选 ${state.formTags.length} 个`;
  grid.innerHTML = allTags.map(tag => {
    const active = state.formTags.includes(tag);
    return `
      <button type="button" data-preset-tag="${escapeHTML(tag)}" class="px-2.5 py-1.5 rounded-full text-[11px] font-medium border transition ${
        active ? 'bg-ink text-white border-ink shadow-sm' : 'bg-paper text-ink/80 border-ink/8 hover:border-ink/25'
      }">
        ${active ? '✓ ' : ''}${escapeHTML(tag)}
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-preset-tag]').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-preset-tag');
      state.formTags = state.formTags.includes(t)
        ? state.formTags.filter(x => x !== t)
        : [...state.formTags, t];
      renderPresetTagsUI();
    });
  });
}

function addCustomTag() {
  const input = document.getElementById('customTagInput');
  const val = input.value.trim();
  if (!val) return;
  if (!state.formTags.includes(val)) state.formTags.push(val);
  input.value = '';
  renderPresetTagsUI();
}

async function handleAddSubmit() {
  if (state.isSaving) return;
  const name = document.getElementById('fName').value.trim();
  if (!name) {
    showToast('请先填写店铺或景点名称');
    document.getElementById('fName').focus();
    return;
  }

  const editingId = state.editingPlaceId;
  state.isSaving = true;
  const btn = document.getElementById('submitPlaceBtn');
  btn.textContent = editingId ? '更新中...' : '保存中...';

  try {
    const packedNotes = packPlaceNotes(
      document.getElementById('fOpenHours').value,
      document.getElementById('fNotes').value
    );

    const payload = {
      name,
      category: state.formCat,
      country: document.getElementById('fCountry').value.trim() || (IS_OVERSEAS ? '海外' : '中国'),
      city: document.getElementById('fCity').value.trim() || (IS_OVERSEAS ? '未标注' : '深圳'),
      address: document.getElementById('fAddress').value.trim(),
      lat: state.formLat,
      lng: state.formLng,
      rating1: state.formRating1,
      rating2: state.formRating2,
      price: normalizePriceInput(document.getElementById('fPrice').value),
      tags: [...state.formTags],
      review: document.getElementById('fReview').value.trim(),
      notes: packedNotes
    };

    const saved = editingId
      ? await updatePlaceById(editingId, payload)
      : await createPlace(payload);

    document.getElementById('addPlaceForm').reset();
    state.formTags = [];
    closeAddModal();

    if (!editingId) {
      state.selectedCity = 'all';
      state.selectedCategory = 'all';
    }
    renderAll();

    const belongsHere = IS_OVERSEAS ? !isDomesticPlace(saved) : isDomesticPlace(saved);
    if (belongsHere) {
      selectPlace(saved.id, true);
      showToast(editingId ? `已更新「${saved.name}」` : `已保存「${saved.name}」`);
    } else {
      closeDetailSheet();
      showToast(`已保存「${saved.name}」，已归入${IS_OVERSEAS ? '国内版' : '海外版'}`);
    }
  } catch (err) {
    showToast((editingId ? '更新失败：' : '保存失败：') + err.message);
  } finally {
    state.isSaving = false;
    btn.textContent = state.editingPlaceId ? '保存修改' : (IS_OVERSEAS ? '保存海外足迹' : '保存足迹');
  }
}

// =============================================================================
// RANDOMIZER, OVERSEAS TILE SWITCH & GLOBAL EVENTS
// =============================================================================
let currentRandomPlace = null;
function openRandomPicker() {
  const pool = getFilteredPlaces();
  if (pool.length === 0) { showToast('当前筛选下没有可抽取的地点'); return; }
  document.getElementById('randomModal').classList.remove('hidden');
  runRandomShuffle(pool);
  if (window.lucide) lucide.createIcons();
}

function runRandomShuffle(pool) {
  const titleEl = document.getElementById('randomPickTitle');
  const subEl = document.getElementById('randomPickSub');
  let ticks = 0;
  const timer = setInterval(() => {
    const c = pool[Math.floor(Math.random() * pool.length)];
    titleEl.textContent = c.name;
    subEl.textContent = `${c.city} · ${CATEGORIES[c.category].label}`;
    ticks++;
    if (ticks >= 10) {
      clearInterval(timer);
      currentRandomPlace = c;
      subEl.textContent = [c.country, c.city, `${CATEGORIES[c.category].emoji} ${CATEGORIES[c.category].label}`, formatDisplayPrice(c.price, c.category)].filter(Boolean).join(' · ');
    }
  }, 65);
}

function toggleOverseasMapStyle() {
  if (!IS_OVERSEAS) return;
  const labelEl = document.getElementById('mapStyleLabelDesktop');
  if (state.overseasTileStyle === 'esri') {
    map.removeLayer(esriLayer);
    cartoLayer.addTo(map);
    state.overseasTileStyle = 'carto';
    if (labelEl) labelEl.textContent = 'Carto 极简';
    showToast('已切换为 Carto 极简底图');
  } else {
    map.removeLayer(cartoLayer);
    esriLayer.addTo(map);
    state.overseasTileStyle = 'esri';
    if (labelEl) labelEl.textContent = 'Esri 全球';
    showToast('已切换为 Esri 全球底图');
  }
}

function renderAll() {
  syncOwnerControls();
  renderOtherRegionBadges();
  renderCategoryPills();
  renderCityDropdown();
  renderMarkers();
  renderSidePanel();
  if (window.lucide) lucide.createIcons();
}

// Bind Events
document.getElementById('cityDropdownBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  document.getElementById('cityDropdownMenu').classList.toggle('hidden');
});
document.addEventListener('click', () => document.getElementById('cityDropdownMenu').classList.add('hidden'));

document.querySelectorAll('.desktop-tab, .mobile-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.getAttribute('data-tab');
    if (state.activeTab !== 'map' && window.innerWidth < 1024) closeDetailSheet();
    renderSidePanel();
  });
});

const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
searchInput.addEventListener('input', () => {
  state.searchQuery = searchInput.value;
  clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
  renderMarkers();
  renderSidePanel();
});
clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  state.searchQuery = '';
  clearSearchBtn.classList.add('hidden');
  renderMarkers();
  renderSidePanel();
});

document.getElementById('sortSelect').addEventListener('change', (e) => {
  state.sortBy = e.target.value;
  renderSidePanel();
});

const mapStyleBtnDesktop = document.getElementById('mapStyleBtnDesktop');
const mapStyleBtnMobile = document.getElementById('mapStyleBtnMobile');
if (mapStyleBtnDesktop) mapStyleBtnDesktop.addEventListener('click', toggleOverseasMapStyle);
if (mapStyleBtnMobile) mapStyleBtnMobile.addEventListener('click', toggleOverseasMapStyle);

document.getElementById('locateBtnMobile').addEventListener('click', () => {
  flyToSelectedCity(true);
  showToast('已定位至当前足迹范围');
});

document.getElementById('openAddBtnDesktop').addEventListener('click', openAddModal);
document.getElementById('openAddBtnMobile').addEventListener('click', openAddModal);
document.getElementById('closeAddModalBtn').addEventListener('click', closeAddModal);
document.getElementById('addModalOverlay').addEventListener('click', (e) => { if (e.target.id === 'addModalOverlay') closeAddModal(); });

document.querySelectorAll('.f-cat-btn').forEach(btn => {
  btn.addEventListener('click', () => { state.formCat = btn.getAttribute('data-cat'); syncAddFormUI(); });
});
document.getElementById('setFreePriceBtn').addEventListener('click', () => {
  document.getElementById('fPrice').value = '免费';
});

document.getElementById('poiSearchBtn').addEventListener('click', runPoiSearch);
document.getElementById('poiSearchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runPoiSearch(); } });
document.getElementById('toggleManualLocBtn').addEventListener('click', () => document.getElementById('manualLocBox').classList.toggle('hidden'));
['fCountry', 'fCity', 'fAddress'].forEach(id => document.getElementById(id).addEventListener('input', updateMatchedSummary));
document.getElementById('addCustomTagBtn').addEventListener('click', addCustomTag);
document.getElementById('customTagInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomTag(); } });
document.getElementById('startMapPickBtn').addEventListener('click', enterPickMode);
document.getElementById('cancelPickBtn').addEventListener('click', () => exitPickMode(true));
document.getElementById('submitPlaceBtn').addEventListener('click', handleAddSubmit);

document.getElementById('randomBtnDesktop').addEventListener('click', openRandomPicker);
document.getElementById('randomBtnTop').addEventListener('click', openRandomPicker);
document.getElementById('closeRandomBtn').addEventListener('click', () => document.getElementById('randomModal').classList.add('hidden'));
document.getElementById('randomAgainBtn').addEventListener('click', () => { const pool = getFilteredPlaces(); if (pool.length) runRandomShuffle(pool); });
document.getElementById('randomGoBtn').addEventListener('click', () => {
  document.getElementById('randomModal').classList.add('hidden');
  if (currentRandomPlace) {
    if (window.innerWidth < 1024) state.activeTab = 'map';
    selectPlace(currentRandomPlace.id, true);
  }
});

window.addEventListener('resize', () => { map.invalidateSize(); renderSidePanel(); });

// =============================================================================
// BOOTSTRAP
// =============================================================================
async function init() {
  if (sb) {
    const { data } = await sb.auth.getSession();
    state.user = data?.session?.user || null;
  }
  await loadPlaces();
  setTimeout(() => map.invalidateSize(), 200);
}
init();
