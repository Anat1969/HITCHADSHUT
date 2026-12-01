import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MlMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { FeatureCollection } from 'geojson'
import { bboxOf } from '../lib/geo'
import { applyMapLibre, LOOK, MAPLIBRE_OPTIONS } from '../lib/urban-standard/urban-standard.js'
import { BLUE_LINE } from '../lib/labels'
import { facadeImage } from '../lib/facade'
import { landUseColor } from '../lib/mapColors'
import { BUILDING_COLOR, inRing, modelFeatures, planAppUrl, type BuildingPlan } from '../lib/buildingPlans'

maplibregl.setWorkerUrl(workerUrl)

const BASE_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'

/** The three modes, the same as the PLANS-GH entry page (ענת, 01.12.2026):
 *  today   = the city as it is, grey; what is planned shows only as a faint white ghost.
 *  planned = the TABA: every volume in its land-use colour (Mavat legend, shared standard); approved opaque, in planning translucent.
 *  after   = the building plans: approved volumes and the building-plan models with a facade (illustration); in planning grey and translucent. */
export type CityView = 'today' | 'planned' | 'after'
export type Stage = 'approved' | 'planning'

export interface CityPlan {
  plan_number: string
  title: string
  status: string
  stage: Stage
  kind: string
  units_existing: number | null
  units_planned: number | null
  center: [number, number] | null
  height_max: number | null
}

export interface CityTwinModel {
  built_at: string
  boundaries: FeatureCollection
  massing: FeatureCollection
  demolish: FeatureCollection
  context: FeatureCollection
  plans: CityPlan[]
}

// Stage is told by tone, opacity and the dashed boundary, never by blue: blue is the plan boundary (shared standard, LOOK).
export const STAGE_COLOR: Record<Stage, string> = { approved: '#3D3D3B', planning: '#9C9B97' }

interface Props {
  twin: CityTwinModel
  view: CityView
  focus: string | null
  onPick: (planNumber: string | null) => void
  /** Building plans (PLANS-GH): their lots in bronze. Empty hides them. */
  buildingPlans?: BuildingPlan[]
  /** Show the urban renewal plans (boundaries and volumes). */
  showRenewal?: boolean
}

const PLANNING_GREY = '#9C9B97'

export default function CityMap3D({ twin, view, focus, onPick, buildingPlans = [], showRenewal = true }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)
  const [ready, setReady] = useState(false)
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const bpRef = useRef(buildingPlans)
  bpRef.current = buildingPlans
  const popRef = useRef<maplibregl.Popup | null>(null)

  useEffect(() => {
    if (!el.current) return
    // Opening view: the plans with homes (the port plan and the city-wide public plots plan would zoom the city out).
    const homes = new Set(twin.plans.filter((p) => p.kind !== 'infrastructure' && p.units_planned).map((p) => p.plan_number))
    const b =
      bboxOf({ type: 'FeatureCollection', features: twin.boundaries.features.filter((f) => homes.has(f.properties?.plan_number)) }) ??
      bboxOf(twin.boundaries)!
    const map = new maplibregl.Map({
      ...MAPLIBRE_OPTIONS,
      container: el.current,
      style: BASE_STYLE_URL,
      bounds: [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      fitBoundsOptions: { padding: 40 },
      pitch: 55,
      bearing: -24,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
    })
    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'top-left')
    // Map Interaction Standard (shared with PLANS-GH): same mouse, touch and keys in every map.
    const std = applyMapLibre(map, { clear: () => pickRef.current(null) })
    // The page can switch to full screen: keep the canvas the size of its box.
    const ro = new ResizeObserver(() => map.resize())
    ro.observe(el.current)

    map.on('load', () => {
      map.setLight({ anchor: 'map', position: [1.4, 215, 35], color: '#FFFFFF', intensity: 0.42 })
      if (!map.hasImage('facade')) map.addImage('facade', facadeImage())
      map.addSource('context', { type: 'geojson', data: twin.context })
      map.addSource('demolish', { type: 'geojson', data: twin.demolish })
      map.addSource('massing', { type: 'geojson', data: twin.massing })
      map.addSource('boundaries', { type: 'geojson', data: twin.boundaries })

      map.addLayer({
        id: 'context',
        type: 'fill-extrusion',
        source: 'context',
        paint: {
          'fill-extrusion-color': '#D2D2D0',
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-opacity': 0.85,
          'fill-extrusion-vertical-gradient': true,
        },
      })
      map.addLayer({
        id: 'demolish',
        type: 'fill-extrusion',
        source: 'demolish',
        paint: {
          'fill-extrusion-color': '#8C8C8A',
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      })
      map.addLayer({
        id: 'boundary-fill',
        type: 'fill',
        source: 'boundaries',
        paint: { 'fill-color': BLUE_LINE, 'fill-opacity': 0.06 },
      })
      // The blue line of every plan: solid when approved, dashed while still in planning.
      map.addLayer({
        id: 'boundary-line',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'stage'], 'approved'],
        paint: { 'line-color': BLUE_LINE, 'line-width': 1.6 },
      })
      map.addLayer({
        id: 'boundary-line-planning',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'stage'], 'planning'],
        paint: { 'line-color': BLUE_LINE, 'line-width': 1.6, 'line-dasharray': [3, 2] },
      })
      // Approved volumes opaque; planned ones translucent (opacity is per layer, so two layers).
      for (const stage of ['approved', 'planning'] as Stage[]) {
        map.addLayer({
          id: `massing-${stage}`,
          type: 'fill-extrusion',
          source: 'massing',
          filter: ['all', ['==', ['get', 'stage'], stage], ['!=', ['get', 'replaced'], true]],
          paint: {
            'fill-extrusion-color': landUseColor(STAGE_COLOR[stage]),
            'fill-extrusion-height': ['get', 'top'],
            'fill-extrusion-base': ['coalesce', ['get', 'base'], 0],
            'fill-extrusion-opacity': stage === 'approved' ? LOOK.approved.opacity! : LOOK.planning.opacity!,
            'fill-extrusion-vertical-gradient': true,
          },
        })
      }
      // "After": the approved volumes with a facade.
      map.addLayer({
        id: 'massing-after',
        type: 'fill-extrusion',
        source: 'massing',
        filter: ['all', ['==', ['get', 'stage'], 'approved'], ['!=', ['get', 'replaced'], true]],
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-pattern': 'facade',
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-base': ['coalesce', ['get', 'base'], 0],
          'fill-extrusion-opacity': 1,
          'fill-extrusion-vertical-gradient': true,
        },
      })
      // Overlapping plans (a city-wide plan contains the others): pick the volume under the cursor, else the smallest boundary.
      const area = (pn: string) => {
        const b = bboxOf({ type: 'FeatureCollection', features: twin.boundaries.features.filter((f) => f.properties?.plan_number === pn) })
        return b ? (b[2] - b[0]) * (b[3] - b[1]) : Infinity
      }
      const pick = (e: maplibregl.MapMouseEvent) => {
        // Building plans come first (ענת, 01.12.2026): the blue line of a big renewal plan must not cover them.
        const bl = ['building-model', 'building-fill'].filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none')
        const bh = bl.length ? map.queryRenderedFeatures(e.point, { layers: bl }) : []
        const bpn = bh.map((f) => f.properties?.plan_number).find(Boolean)
        if (bpn) {
          const bp = bpRef.current.find((b) => b.plan_number === bpn)
          const H = (x: unknown) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
          popRef.current?.remove()
          popRef.current = new maplibregl.Popup({ className: 'bp-pop', closeButton: true, maxWidth: '280px' })
            .setLngLat(e.lngLat)
            .setHTML(`<b>${H(bp?.title ?? bpn)}</b><span>תוכנית בינוי ${H(String(bpn).replace('תב/', ''))}${bp?.underlying_plan ? ` · לפי תוכנית ${H(bp.underlying_plan)}` : ''}</span>${bp?.decision ? `<span>${H(bp.decision)}</span>` : ''}<a href="${planAppUrl(String(bpn))}" target="_blank" rel="noreferrer">לתוכנית הבינוי, עם המודל וחוות הדעת</a>`)
            .addTo(map)
          return
        }
        popRef.current?.remove()
        const hits = map.queryRenderedFeatures(e.point, { layers: ['massing-approved', 'massing-planning', 'massing-after', 'boundary-fill'] })
        const vol = hits.find((f) => f.layer.id !== 'boundary-fill')
        const pns = hits.map((f) => String(f.properties?.plan_number ?? '')).filter(Boolean)
        const pn = vol?.properties?.plan_number ?? pns.sort((a, b) => area(a) - area(b))[0]
        // Standard: a click on empty ground clears the selection.
        pickRef.current(pn ? String(pn) : null)
      }
      map.on('click', pick)
      for (const id of ['massing-approved', 'massing-planning', 'massing-after', 'boundary-fill', 'building-fill', 'building-model']) {
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'))
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''))
      }
      map.addSource('building', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({ id: 'building-fill', type: 'fill', source: 'building', paint: { 'fill-color': BUILDING_COLOR, 'fill-opacity': 0.22 } })
      map.addLayer({ id: 'building-line', type: 'line', source: 'building', paint: { 'line-color': BUILDING_COLOR, 'line-width': 1.6, 'line-dasharray': [2, 1.5] } })
      // The detailed models of the building plans (PLANS-GH floors.json): they replace the TABA volumes they cover.
      map.addSource('building-model', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({
        id: 'building-model',
        type: 'fill-extrusion',
        source: 'building-model',
        paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'prov'], 'computed'], '#D8D0BF', '#E9E2D3'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.96, 'fill-extrusion-vertical-gradient': true },
      })
      // Roofs for "after": the facade pattern also lands on the tops, so a thin light slab covers each roof.
      for (const [id, src, filter] of [
        ['massing-roof', 'massing', ['all', ['==', ['get', 'stage'], 'approved'], ['!=', ['get', 'replaced'], true]]],
        ['building-roof', 'building-model', ['has', 'top']],
      ] as const)
        map.addLayer({
          id,
          type: 'fill-extrusion',
          source: src,
          filter: filter as maplibregl.FilterSpecification,
          layout: { visibility: 'none' },
          paint: {
            'fill-extrusion-color': '#E6E3DC',
            'fill-extrusion-base': ['max', 0, ['-', ['get', 'top'], 0.3]],
            'fill-extrusion-height': ['+', ['get', 'top'], 0.05],
            'fill-extrusion-opacity': 1,
          },
        })
      setReady(true)
    })
    return () => {
      ro.disconnect()
      std.unbind()
      map.remove()
      mapRef.current = null
    }
  }, [twin])

  // The three modes. Paint transitions in MapLibre make the change soft; nothing moves, only the look.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const P = (id: string, k: string, v: unknown) => map.getLayer(id) && map.setPaintProperty(id, k as Parameters<MlMap['setPaintProperty']>[1], v as Parameters<MlMap['setPaintProperty']>[2])
    const V = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    const renewal = showRenewal
    if (view === 'today') {
      // the city as it is; what is planned is a faint white ghost (PLANS-GH: white, 0.1)
      for (const st of ['approved', 'planning'] as Stage[]) {
        P(`massing-${st}`, 'fill-extrusion-color', '#FFFFFF')
        P(`massing-${st}`, 'fill-extrusion-opacity', 0.1)
        V(`massing-${st}`, renewal)
      }
      V('massing-after', false)
      V('massing-roof', false)
      V('building-roof', false)
      V('building-model', false)
      P('demolish', 'fill-extrusion-height', ['get', 'h'])
      P('context', 'fill-extrusion-color', '#D2D2D0')
    } else if (view === 'planned') {
      for (const st of ['approved', 'planning'] as Stage[]) {
        P(`massing-${st}`, 'fill-extrusion-color', landUseColor(STAGE_COLOR[st]))
        P(`massing-${st}`, 'fill-extrusion-opacity', st === 'approved' ? LOOK.approved.opacity! : LOOK.planning.opacity!)
        V(`massing-${st}`, renewal)
      }
      V('massing-after', false)
      V('massing-roof', false)
      V('building-roof', false)
      V('building-model', true)
      P('building-model', 'fill-extrusion-pattern', undefined)
      P('demolish', 'fill-extrusion-height', 0)
      P('context', 'fill-extrusion-color', '#D2D2D0')
    } else {
      V('massing-approved', false)
      V('massing-after', renewal)
      V('massing-roof', renewal)
      V('building-roof', true)
      P('massing-planning', 'fill-extrusion-color', PLANNING_GREY)
      P('massing-planning', 'fill-extrusion-opacity', 0.35)
      V('massing-planning', renewal)
      V('building-model', true)
      P('building-model', 'fill-extrusion-pattern', 'facade')
      P('demolish', 'fill-extrusion-height', 0)
      // the existing city a little darker, so the new buildings stand out (as in PLANS-GH)
      P('context', 'fill-extrusion-color', '#BDBCB8')
    }
  }, [view, ready, showRenewal])

  // Building plans (PLANS-GH) and the renewal plans on or off.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const src = map.getSource('building') as maplibregl.GeoJSONSource | undefined
    src?.setData({
      type: 'FeatureCollection',
      features: buildingPlans
        .filter((b) => b.geometry)
        .map((b) => ({ type: 'Feature', properties: { plan_number: b.plan_number, title: b.title }, geometry: b.geometry! })),
    })
    // Replacement without overlap: a TABA volume whose centre is inside a detailed model is not drawn; the rest of the TABA stays.
    const { blocks, foot } = modelFeatures(buildingPlans)
    ;(map.getSource('building-model') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: blocks })
    const ms = map.getSource('massing') as maplibregl.GeoJSONSource | undefined
    if (ms && foot.length) {
      const features = twin.massing.features.map((f) => {
        const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates[0][0] : []) as [number, number][]
        const cx = ring.reduce((s, q) => s + q[0], 0) / (ring.length || 1), cy = ring.reduce((s, q) => s + q[1], 0) / (ring.length || 1)
        return { ...f, properties: { ...f.properties, replaced: foot.some((r) => inRing(cx, cy, r)) } }
      })
      ms.setData({ type: 'FeatureCollection', features })
    }
    const vis = showRenewal ? 'visible' : 'none'
    for (const id of ['boundary-fill', 'boundary-line', 'boundary-line-planning'])
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis)
  }, [buildingPlans, showRenewal, ready])

  // Fly to one plan.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !focus) return
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: twin.boundaries.features.filter((f) => f.properties?.plan_number === focus),
    }
    const b = bboxOf(fc)
    if (b)
      map.fitBounds(
        [
          [b[0], b[1]],
          [b[2], b[3]],
        ],
        { padding: 80, pitch: 58, duration: 1200, maxZoom: 17 },
      )
  }, [focus, ready, twin])

  return (
    <div
      ref={el}
      className="city-map"
      role="img"
      aria-label="מודל תלת-ממדי של העיר: המבנים של היום, התוכניות המאושרות והתוכניות שבתכנון"
    />
  )
}
