import { Link } from 'react-router-dom';
import { Map } from 'lucide-react';
import { Alert, Card, PageHeader } from '../components/ui/index.jsx';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import ChartCard from '../components/charts/ChartCard.jsx';
import { COLORS, Columns } from '../components/charts/Charts.jsx';
import { AnnualLossChart, ExportChart, RegionLossChart } from '../components/charts/prepared.jsx';
import Checklist from '../components/data/Checklist.jsx';
import { useProject } from '../store/hooks.js';
import { useStore } from '../store/store.js';
import { fmt } from '../lib/format.js';

const figure = (raw, digits = 0) => ({ raw, text: fmt(raw, digits) });
const km2 = (ha) => (ha === null ? null : ha / 100);

function NdviYears() {
  const { ndvi } = useProject();
  const rows = [...ndvi].sort((a, b) => a.year - b.year).map((d) => ({ year: d.year, mean: d.meta.stats.mean, name: d.name }));
  return (
    <ChartCard title="Mean NDVI by year" unit="NDVI, −1 to 1" dataset={ndvi[0]} captureId="ndvi" rows={rows} note={rows.length === 1 ? 'Only one year is available, so there is nothing to compare yet.' : 'Mean of all valid cells in each raster.'}
      columns={[{ key: 'year', label: 'Year', num: true, render: (r) => r.year }, { key: 'name', label: 'Raster' }, { key: 'mean', label: 'Mean NDVI', num: true, render: (r) => fmt(r.mean, 3) }]}
      empty={rows.length ? null : { text: 'Upload NDVI rasters for at least two years.' }}>
      <Columns data={rows} x="year" digits={3} series={[{ key: 'mean', name: 'Mean NDVI', color: COLORS.forest }]} />
    </ChartCard>
  );
}

export default function OverviewPage() {
  const p = useProject();
  const unit = useStore((s) => s.settings.volumeUnit);
  const months = p.exports.filter((r) => r.volumeKg !== null || r.valueUsd !== null).length;
  const period = p.exports.length ? `${months} month(s) reported` : '';
  const latestNdvi = p.ndvi[0];
  const population = p.populationDs?.records ?? [];
  const lossYears = p.lossSource === p.lossTable && p.loss.length ? `Sum of ${p.loss[0].year}–${p.loss.at(-1).year}` : 'Mapped loss';

  return (
    <>
      <PageHeader title="Tin mining and the environment in Bangka Belitung" actions={<Link to="/map" className="inline-flex min-h-9 items-center gap-2 rounded-md border border-[#b8c4cd] bg-white px-3.5 font-medium hover:bg-[#eef2f5]"><Map size={16} aria-hidden />Open map</Link>}>
        Where tin is mined, where tree cover was lost, and how exports changed. Figures come only from the loaded datasets.
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Study area" color={COLORS.water} unit="km²" value={figure(km2(p.studyAreaHa))} dataset={p.studyDs} detail="Geodesic land area" missing="Needs administrative boundaries." to="/data?role=boundary_regency" />
        <StatCard label="Mapped mining area" color={COLORS.mining} unit="km²" value={figure(km2(p.miningAreaHa), 1)} dataset={p.miningDs} detail={p.miningDs?.role === 'mining_osm' ? 'OpenStreetMap, may be incomplete' : 'Observed footprint, overlaps counted once'} missing={p.miningDs === null ? 'Needs observed mining polygons. Permits are not counted.' : ''} to="/data?role=mining_footprint" />
        <StatCard label="Tree-cover loss" color={COLORS.loss} unit="ha" value={figure(p.lossArea)} dataset={p.lossSource} detail={p.lossCoverage ? `${p.lossCoverage}. ${lossYears}` : lossYears} missing="Needs loss statistics or a loss layer." to="/data?role=table_tree_loss" />
        <StatCard label="Average NDVI" color={COLORS.forest} unit="" value={figure(latestNdvi?.meta.stats.mean ?? null, 3)} dataset={latestNdvi} detail={latestNdvi ? `Year ${latestNdvi.year}` : ''} missing="Needs an NDVI raster." to="/data?role=ndvi" />
        <StatCard label="Tin export volume" color={COLORS.water} unit={unit === 't' ? 'tonnes' : 'kg'} value={figure(p.volumeKg === null ? null : p.volumeKg / (unit === 't' ? 1000 : 1))} dataset={p.exportDs} detail={period} missing="Needs tin export statistics." to="/data?role=table_export" />
        <StatCard label="Tin export value" color={COLORS.value} unit="million USD" value={figure(p.valueUsd === null ? null : p.valueUsd / 1e6, 1)} dataset={p.exportDs} detail={period} missing="Needs tin export statistics." to="/data?role=table_export" />
      </div>

      <Alert tone="info" title="Reading these figures" className="my-5">Mining and tree-cover loss in the same place are a spatial coincidence. Trends that move together are a correlation. Neither shows that mining caused the loss.</Alert>

      <div className="grid gap-5 xl:grid-cols-2">
        <AnnualLossChart />
        <RegionLossChart />
        <ExportChart field="volumeKg" />
        <ExportChart field="valueUsd" />
        <NdviYears />
        <Checklist />
      </div>
      {population.length > 0 && (
        <Card className="mt-5" title="Population by regency / city" subtitle={`Source: ${p.populationDs.source}`} bodyClass="">
          <DataTable rows={population} fileName="population" columns={[{ key: 'region', label: 'Regency / city' }, { key: 'year', label: 'Year', num: true, render: (r) => r.year ?? p.populationDs.year ?? '—' }, { key: 'population', label: 'Population', num: true, render: (r) => fmt(r.population) }, { key: 'growth', label: 'Growth (%)', num: true, render: (r) => fmt(r.growth, 2) }, { key: 'density', label: 'Density (per km²)', num: true, render: (r) => fmt(r.density, 1) }]} />
        </Card>
      )}
    </>
  );
}
