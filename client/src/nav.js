import { Database, FileText, Grid3x3, Info, LayoutDashboard, Leaf, Map, Radar, Settings, Ship } from 'lucide-react';

export const NAV = [
  { path: '/', label: 'Overview Dashboard', icon: LayoutDashboard }, { path: '/map', label: 'Interactive GIS Map', icon: Map }, { path: '/raster', label: 'Raster Analysis', icon: Grid3x3 },
  { path: '/spatial', label: 'Spatial Analysis', icon: Radar },
  { path: '/environment', label: 'Environmental Monitoring', icon: Leaf }, { path: '/exports', label: 'Tin Export Statistics', icon: Ship }, { path: '/data', label: 'Data Management', icon: Database },
  { path: '/reports', label: 'Reports', icon: FileText }, { path: '/project', label: 'Project Information', icon: Info }, { path: '/settings', label: 'Settings', icon: Settings },
];
