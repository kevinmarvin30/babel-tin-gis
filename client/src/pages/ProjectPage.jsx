import { Card, PageHeader, Tag } from '../components/ui/index.jsx';
import { LIMITATIONS, METHODS, OBJECTIVES, OUTPUTS, QUESTIONS, SOURCES, STUDY_AREA, TITLE } from '../lib/content.js';
import { useProject, useRoles } from '../store/hooks.js';
import { fmt } from '../lib/format.js';
import { roleLabel } from '../lib/roles.js';

const DISTINCTIONS = [
  ['Spatial coincidence', 'Loss and mining occur in the same place. This is what the overlap tool measures.'],
  ['Correlation', 'Two figures rise or fall together, such as exports and annual loss. Other factors can drive both.'],
  ['Causation', 'One produced the other. This needs evidence of order in time, a mechanism and a comparison with similar areas that were not mined.'],
];

export default function ProjectPage() {
  const { datasets } = useRoles();
  const { studyAreaHa } = useProject();
  return (
    <>
      <PageHeader title={TITLE}>{STUDY_AREA}</PageHeader>
      <div className="prose-doc grid gap-5 xl:grid-cols-2">
        <Card title="Background">
          <p>Bangka Belitung is Indonesia’s main tin-producing province. Mining takes place on land and at sea, by licensed companies and by small-scale miners. Open pits remove vegetation and can leave water-filled voids locally known as <i lang="id">kolong</i>.</p>
          <p className="mt-2">The islands have also lost tree cover to plantations, fire and settlement. This project examines where mining and tree-cover loss coincide, and sets that beside provincial export figures.</p>
        </Card>
        <Card title="Study area">
          <p>The province consists mainly of Bangka and Belitung islands, east of Sumatra. It has six regencies (Bangka, West Bangka, Central Bangka, South Bangka, Belitung and East Belitung) and one city, Pangkalpinang.</p>
          <p className="mt-2">Approximate extent: 105.0° to 108.5° E, 1.3° to 3.4° S. Area from the uploaded boundaries: <b>{studyAreaHa ? `${fmt(studyAreaHa / 100)} km²` : 'data unavailable'}</b>.</p>
        </Card>
        <Card title="Research questions"><ol>{QUESTIONS.map((q) => <li key={q}>{q}</li>)}</ol></Card>
        <Card title="Objectives"><ul>{OBJECTIVES.map((o) => <li key={o}>{o}</li>)}</ul></Card>
        <Card title="Coincidence, correlation and cause" className="xl:col-span-2">
          <dl className="grid gap-4 md:grid-cols-3">{DISTINCTIONS.map(([t, d]) => <div key={t}><dt className="font-semibold">{t}</dt><dd className="mt-1 text-ink-2">{d}</dd></div>)}</dl>
        </Card>
        <Card title="Dataset sources" className="xl:col-span-2" bodyClass="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead><tr className="bg-[#f5f7f9] text-left">{['Dataset', 'Provider', 'Used for'].map((h) => <th key={h} className="px-4 py-2 font-medium text-ink-2">{h}</th>)}</tr></thead>
            <tbody>{SOURCES.map((s) => <tr key={s.name} className="border-t border-[#edf1f3]"><td className="px-4 py-2"><a href={s.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{s.name}</a></td><td className="px-4 py-2">{s.provider}</td><td className="px-4 py-2">{s.use}</td></tr>)}</tbody>
          </table>
          <div className="border-t border-line px-4 py-3"><h3 className="mb-2 font-medium">Loaded in this workspace</h3>{datasets.length ? <ul className="!list-none space-y-1 !pl-0">{datasets.map((d) => <li key={d.id} className="!max-w-none"><Tag>{roleLabel(d.role)}</Tag> {d.name}{d.year ? `, ${d.year}` : ''}. {d.source}</li>)}</ul> : <p>No datasets uploaded yet.</p>}</div>
        </Card>
        <Card title="Methodology"><dl className="space-y-3">{METHODS.map(([t, d]) => <div key={t}><dt className="font-medium">{t}</dt><dd className="max-w-[70ch] text-ink-2">{d}</dd></div>)}</dl></Card>
        <div className="space-y-5">
          <Card title="Limitations"><ul>{LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul></Card>
          <Card title="Expected outputs"><ul>{OUTPUTS.map((o) => <li key={o}>{o}</li>)}</ul></Card>
        </div>
      </div>
    </>
  );
}
