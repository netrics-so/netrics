import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Braces,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleExclamationPoint,
  CircleUser,
  Copy,
  Database,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  Hammer,
  House,
  Inbox,
  Info,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  type LucideIcon,
  Menu,
  Monitor,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Table2,
  Target,
  Trash,
  TriangleExclamationPoint,
  Tv,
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
  api: Braces,
  "arrow-down-right": ArrowDownRight,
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
  error: CircleExclamationPoint,
  "external-link": ExternalLink,
  folder: Folder,
  goal: Target,
  hide: EyeOff,
  home: House,
  inbox: Inbox,
  info: Info,
  language: Languages,
  lock: Lock,
  menu: Menu,
  "menu-expand": PanelLeftOpen,
  "menu-minimize": PanelLeftClose,
  more: Ellipsis,
  palette: Palette,
  pencil: Pencil,
  plug: Plug,
  plus: Plus,
  refresh: RefreshCw,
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
  warning: TriangleExclamationPoint,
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
