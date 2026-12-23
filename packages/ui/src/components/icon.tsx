import {
  Activity,
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Bell,
  Braces,
  Building2,
  ChartColumn,
  ChartLine,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleDot,
  CircleExclamationPoint,
  CircleUser,
  ClipboardPaste,
  Clock,
  Copy,
  CopyPlus,
  Database,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  Funnel,
  Gauge,
  Grid3x3,
  GripVertical,
  Hammer,
  Hourglass,
  House,
  Image,
  Images,
  Inbox,
  Info,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  List,
  ListChecks,
  Lock,
  LogOut,
  type LucideIcon,
  Maximize,
  Menu,
  Minimize,
  Minus,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Pause,
  Pencil,
  Play,
  Plug,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Rows3,
  Scale,
  Search,
  Settings,
  Sheet,
  ShieldCheck,
  Sigma,
  Star,
  Sun,
  Table2,
  Target,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash,
  TrendingUp,
  TriangleExclamationPoint,
  Tv,
  Type,
  Undo2,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

/*
 * The one icon set of the admin interface (Lucide, spec "Components in
 * stage 1"). Each name is imported on its own, so only the glyphs listed
 * here end up in the bundle. A new icon: import it from lucide-react and
 * add a name for it below; names say what the icon means here, not what
 * it draws.
 */
const ICONS = {
  account: CircleUser,
  activity: Activity,
  "align-center": TextAlignCenter,
  "align-end": TextAlignEnd,
  "align-start": TextAlignStart,
  api: Braces,
  "arrow-down": ArrowDown,
  "arrow-down-right": ArrowDownRight,
  "arrow-up": ArrowUp,
  "arrow-up-right": ArrowUpRight,
  bell: Bell,
  build: Hammer,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevrons-up-down": ChevronsUpDown,
  close: X,
  copy: Copy,
  dashboard: LayoutDashboard,
  database: Database,
  duplicate: CopyPlus,
  error: CircleExclamationPoint,
  "external-link": ExternalLink,
  filter: Funnel,
  folder: Folder,
  fullscreen: Maximize,
  "fullscreen-exit": Minimize,
  goal: Target,
  grid: Grid3x3,
  grip: GripVertical,
  hide: EyeOff,
  home: House,
  image: Image,
  inbox: Inbox,
  info: Info,
  language: Languages,
  lock: Lock,
  menu: Menu,
  "menu-expand": PanelLeftOpen,
  "menu-minimize": PanelLeftClose,
  minus: Minus,
  more: Ellipsis,
  palette: Palette,
  "panel-end": PanelRight,
  "panel-start": PanelLeft,
  paste: ClipboardPaste,
  pause: Pause,
  pencil: Pencil,
  play: Play,
  plug: Plug,
  plus: Plus,
  redo: Redo2,
  refresh: RefreshCw,
  reset: RotateCcw,
  search: Search,
  screen: Tv,
  settings: Settings,
  show: Eye,
  shield: ShieldCheck,
  "sign-out": LogOut,
  table: Table2,
  team: Users,
  template: LayoutTemplate,
  "theme-dark": Moon,
  "theme-light": Sun,
  "theme-system": Monitor,
  trash: Trash,
  undo: Undo2,
  upload: Upload,
  warning: TriangleExclamationPoint,
  // One per widget type (the Studio's add palette, rail and inspector),
  // in the domain's order (WIDGET_TYPES).
  "widget-metric": TrendingUp,
  "widget-line": ChartLine,
  "widget-bar": ChartColumn,
  "widget-image": Images,
  "widget-text": Type,
  "widget-clock": Clock,
  "widget-table": Sheet,
  "widget-status": ListChecks,
  "widget-compare": Scale,
  "widget-countdown": Hourglass,
  "widget-gauge": Gauge,
  "widget-review": Star,
  "widget-measure": Sigma,
  "widget-items": List,
  "widget-state": CircleDot,
  "widget-rows": Rows3,
  workspace: Building2,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** Every icon name, in the order above (the gallery shows them all). */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export type IconSize = 14 | 16 | 18 | 20;

export type IconProps = Omit<
  ComponentProps<"svg">,
  "children" | "width" | "height"
> & {
  name: IconName;
  size?: IconSize;
};

/**
 * A decorative glyph in the current text colour. It is hidden from
 * assistive technology: the control or text next to it carries the name.
 */
export function Icon({ name, size = 16, className, ...props }: IconProps) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      aria-hidden="true"
      focusable="false"
      data-slot="icon"
      size={size}
      strokeWidth={1.75}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
}
