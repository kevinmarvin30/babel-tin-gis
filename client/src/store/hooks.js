import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store.js';
import { annualLoss, partialCoverage, sumNullable } from '../lib/data/stats.js';

const newest = (a, b) => (b.year ?? 0) - (a.year ?? 0) || String(b.uploadedAt).localeCompare(String(a.uploadedAt));

export function useRoles() {
  const datasets = useStore((s) => s.datasets);
  return useMemo(() => {
    const ready = datasets.filter((d) => d.status === 'ready');
    const all = (...roles) => ready.filter((d) => roles.includes(d.role)).sort(newest);
    return { datasets: ready, all, latest: (...roles) => all(...roles)[0] ?? null };
  }, [datasets]);
}

/** Headline figures. Each carries its own source, or the reason it is unavailable. Nothing is estimated. */
export function useProject() {
  const { all, latest } = useRoles();
  return useMemo(() => {
    const regency = latest('boundary_regency'); const province = latest('boundary_province');
    const studyDs = [regency, province].find((d) => d?.meta.netAreaHa > 0) ?? null;
    const miningDs = [latest('mining_footprint'), latest('mining_osm')].find((d) => d?.meta.netAreaHa > 0) ?? null;
    const lossTable = latest('table_tree_loss'); const primaryTable = latest('table_primary_loss'); const lossLayer = latest('tree_loss');
    const exportDs = latest('table_export'); const populationDs = latest('table_population'); const extentDs = latest('table_tree_extent');
    const ndvi = all('ndvi').filter((d) => d.meta.stats?.mean !== null && d.meta.stats?.mean !== undefined);
    const loss = annualLoss(lossTable?.records ?? []); const exports = exportDs?.records ?? [];

    let lossArea = sumNullable(loss.map((r) => r.ha)); let lossSource = lossTable;
    if (lossArea === null && lossLayer) {
      lossArea = lossLayer.kind === 'vector' ? lossLayer.meta.netAreaHa ?? null : sumNullable((lossLayer.meta.classes ?? []).filter((c) => c.value > 0).map((c) => c.ha)); lossSource = lossLayer;
    }
    return {
      studyDs, miningDs, lossTable, primaryTable, lossLayer, exportDs, populationDs, extentDs, regency, province, ndvi, loss, exports,
      primary: annualLoss(primaryTable?.records ?? []), lossRecords: lossTable?.records ?? [],
      lossArea, lossSource, lossCoverage: lossSource === lossTable ? partialCoverage(lossTable?.records ?? []) : null, primaryCoverage: partialCoverage(primaryTable?.records ?? []), extentCoverage: partialCoverage(extentDs?.records ?? []),
      studyAreaHa: studyDs?.meta.netAreaHa ?? null, miningAreaHa: miningDs?.meta.netAreaHa ?? null,
      extentHa: sumNullable((extentDs?.records ?? []).map((r) => r.ha)),
      volumeKg: sumNullable(exports.map((r) => r.volumeKg)), valueUsd: sumNullable(exports.map((r) => r.valueUsd)),
    };
  }, [all, latest]);
}

/** Runs an async loader when deps change, ignoring results that arrive after a newer request. */
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, loading: false, error: null }); const run = useRef(0);
  useEffect(() => {
    const id = ++run.current; const p = fn();
    if (!p) { setState({ data: null, loading: false, error: null }); return undefined; }
    setState((s) => ({ ...s, loading: true, error: null }));
    p.then((data) => id === run.current && setState({ data, loading: false, error: null }), (e) => id === run.current && setState({ data: null, loading: false, error: e.message }));
    return () => { run.current++; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
