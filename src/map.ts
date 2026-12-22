import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './map.css'

export type MapCamp = {
  id: string
  name: string
  park: string
  coords: [number, number] // GeoJSON longitude, latitude
}

type Cluster = { centre: L.Point; camps: MapCamp[] }
const position = (camp: MapCamp) => L.latLng(camp.coords[1], camp.coords[0])
const maxZoom = 17

// Recluster on zoom, never on pan. Each marker belongs to exactly one cluster.
// A second pass merges centres that drift together when adding nearby points.
function clusters(map: L.Map, features: MapCamp[]): Cluster[] {
  let groups = features.map(camp => ({ centre: map.project(position(camp)), camps: [camp] }))
  for (;;) {
    const merged: Cluster[] = []
    for (const group of groups) {
      const target = merged.find(other => other.centre.distanceTo(group.centre) < 51)
      if (!target) {
        merged.push(group)
        continue
      }
      const a = target.camps.length, b = group.camps.length
      target.centre = target.centre.multiplyBy(a).add(group.centre.multiplyBy(b)).divideBy(a + b)
      target.camps.push(...group.camps)
    }
    if (groups.length === merged.length) return merged
    groups = merged
  }
}

// A small local outline is drawn beneath street tiles so that a missing tile
// never leaves bare pins on a grey grid. It's for geographic context only.
async function drawContext(map: L.Map, signal: AbortSignal) {
  const response = await fetch('./map/context.geojson', { signal })
  if (!response.ok) throw new Error('Could not load the overview map')
  const geo = await response.json()
  if (signal.aborted) return
  const pane = 'overview'
  map.createPane(pane).style.zIndex = '150'
  L.geoJSON(geo, {
    pane, interactive: false,
    style(feature) {
      switch (feature?.properties.kind) {
        case 'road': return { color: '#fffefa', weight: 1.4, opacity: 0.95 }
        case 'river': return { color: '#9ccad5', weight: 1, opacity: 0.9 }
        case 'state': return { color: '#a6bba1', weight: 1, fillColor: '#e3ebd9', fillOpacity: 1 }
        default: return { color: '#b8c1af', weight: 1, fillColor: '#f3f1e8', fillOpacity: 1 }
      }
    },
    pointToLayer(feature, latlng) {
      const label = document.createElement('span')
      label.textContent = feature.properties.name
      const icon = L.divIcon({ className: 'cs-map-town', html: label, iconSize: [0, 0] })
      const marker = L.marker(latlng, { pane, icon, keyboard: false, interactive: false, zIndexOffset: 1000 })
      const resize = () => marker.setOpacity(map.getZoom() >= feature.properties.zoom ? 1 : 0)
      map.on('zoomend', resize)
      resize()
      return marker
    },
  }).addTo(map)
}

export function createCampMap(element: HTMLElement, onOpen: (id: string) => void) {
  element.classList.add('cs-map')
  element.setAttribute('aria-label', 'Queensland campground map')
  const map = L.map(element, {
    zoomControl: false, zoomSnap: 0.25, minZoom: 3, maxZoom,
    maxBounds: [[-34, 129], [-6, 162]], maxBoundsViscosity: 0.9,
    markerZoomAnimation: false,
  })
  let features: MapCamp[] = []
  const markers = L.layerGroup().addTo(map)
  const abort = new AbortController()
  map.attributionControl.setPrefix(false)
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    updateWhenIdle: true, referrerPolicy: 'strict-origin-when-cross-origin',
    noWrap: true,
  }).addTo(map)
  let failures = 0
  let overviewFailed = false
  const overview = 'Overview only · <a href="https://www.naturalearthdata.com/">Natural Earth</a>'
  const unavailable = 'Background map unavailable'
  tiles.on('tileload', () => { failures = 0 })
  tiles.on('tileerror', () => {
    if (++failures < 4) return
    queueMicrotask(() => {
      if (abort.signal.aborted || !map.hasLayer(tiles)) return
      map.removeLayer(tiles)
      map.attributionControl.addAttribution(overviewFailed ? unavailable : overview)
    })
  })
  void drawContext(map, abort.signal).catch(() => {
    overviewFailed = true
    if (!abort.signal.aborted && !map.hasLayer(tiles)) {
      map.attributionControl.removeAttribution(overview)
      map.attributionControl.addAttribution(unavailable)
    }
  })

  function showPopup(camps: MapCamp[], at: L.LatLng, keyboard = false) {
    const content = document.createElement('div')
    if (camps.length === 1) {
      const heading = document.createElement('strong')
      const park = document.createElement('p')
      heading.textContent = camps[0].name
      park.textContent = camps[0].park
      content.append(heading, park)
    } else {
      const heading = document.createElement('strong')
      heading.textContent = camps.length + ' campgrounds here'
      content.append(heading)
    }
    const choices = document.createElement('div')
    choices.className = 'cs-map-choices'
    for (const camp of camps) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = camps.length === 1 ? 'View campground' : camp.name
      button.addEventListener('click', () => onOpen(camp.id))
      choices.append(button)
    }
    content.append(choices)
    L.popup({
      className: 'cs-map-popup', maxWidth: Math.max(155, Math.min(250, map.getSize().x - 95)),
      minWidth: 155, offset: [0, -15], autoPanPadding: [20, 30],
    }).setLatLng(at).setContent(content).openOn(map)
    if (keyboard) choices.querySelector('button')?.focus({ preventScroll: true })
  }

  function draw() {
    markers.clearLayers()
    for (const { centre, camps } of clusters(map, features)) {
      const count = camps.length
      const at = map.unproject(centre)
      const label = count === 1 ? camps[0].name : count + ' campgrounds'
      const size = count === 1 ? 34 : count < 10 ? 36 : count < 50 ? 40 : 44
      const marker = L.marker(at, {
        icon: L.divIcon({
          className: count > 1 ? 'cs-map-cluster' : 'cs-map-camp',
          iconSize: [size, size],
          html: count > 1 ? String(count) : '<span aria-hidden="true"></span>',
        }),
        title: label, riseOnHover: true,
      })
      function activate(keyboard: boolean) {
        const bounds = L.latLngBounds(camps.map(position))
        if (count === 1 || bounds.getNorthEast().equals(bounds.getSouthWest()) || map.getZoom() >= maxZoom) {
          showPopup(camps, at, keyboard)
          return
        }
        const fit = map.getBoundsZoom(bounds, false, L.point(100, 100))
        if (keyboard) element.focus({ preventScroll: true })
        map.setView(bounds.getCenter(), Math.min(maxZoom, Math.max(map.getZoom() + 1, fit)))
      }
      marker.on('add', () => marker.getElement()?.setAttribute('aria-label', label))
      marker.on('click', () => activate(false))
      marker.on('keydown', event => {
        if (event.originalEvent.key === 'Enter' || event.originalEvent.key === ' ') {
          L.DomEvent.stop(event.originalEvent)
          activate(true)
        }
      })
      marker.addTo(markers)
    }
  }
  function fitAll() {
    map.closePopup()
    const bounds = features.length
      ? L.latLngBounds(features.map(position))
      : L.latLngBounds([[-29, 138], [-10.9, 153.5]])
    const padding = Math.min(50, Math.floor(Math.min(element.clientWidth, element.clientHeight) / 6))
    map.fitBounds(bounds, { padding: [padding, padding], maxZoom: 12, animate: false })
  }
  L.control.zoom({ position: 'topright' }).addTo(map)
  const extent = new L.Control({ position: 'topright' })
  extent.onAdd = () => {
    const button = L.DomUtil.create('button', 'cs-map-fit')
    button.type = 'button'
    button.textContent = 'Fit all'
    button.title = 'Fit all matching campgrounds'
    L.DomEvent.disableClickPropagation(button)
    L.DomEvent.on(button, 'click', fitAll)
    return button
  }
  extent.addTo(map)
  map.on('zoomend', draw)
  const observer = new ResizeObserver(() => {
    map.invalidateSize({ animate: false })
  })
  observer.observe(element)
  return {
    update(next: MapCamp[], fit = true) {
      features = next
      map.closePopup()
      const oldZoom = map.getZoom()
      if (fit || !Number.isFinite(oldZoom)) fitAll()
      if (oldZoom === map.getZoom()) draw()
    },
    focus(id: string) {
      const camp = features.find(row => row.id === id)
      if (!camp) return
      const at = position(camp)
      map.setView(at, Math.max(map.getZoom(), 12), { animate: false })
      showPopup([camp], at)
    },
    destroy() {
      abort.abort()
      observer.disconnect()
      map.remove()
      element.classList.remove('cs-map')
    },
  }
}
