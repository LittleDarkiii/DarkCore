import { NavLink } from "react-router-dom";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { availableNavItems, HIDDEN_SETTING, NAV_GROUPS, parseHidden } from "../../app/navigation";
import { useSetting, useSettings } from "../../lib/store/settings";
import { SeasonCorner } from "../../features/season/SeasonDeco";
import { t } from "../../lib/i18n";

export function Sidebar() {
  const collapsed = useSetting("ui.sidebar.collapsed", "0") === "1";
  const hidden = parseHidden(useSetting(HIDDEN_SETTING, "[]"));
  const setSetting = useSettings((s) => s.set);
  const values = useSettings((s) => s.values);
  const visible = availableNavItems(values).filter((n) => !hidden.includes(n.id));

  return (
    <nav className={collapsed ? "dc-sidebar is-collapsed" : "dc-sidebar"} aria-label={t("Hauptnavigation")}>
      <div className="dc-sidebar__scroll">
        {NAV_GROUPS.filter((g) => visible.some((n) => n.group === g)).map((group) => (
          <div key={group} className="dc-sidebar__group">
            <span className="dc-sidebar__grouplabel">{t(group)}</span>
            {visible.filter((n) => n.group === group).map((item) => (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) => (isActive ? "dc-navitem is-active" : "dc-navitem")}
                title={collapsed ? item.label : undefined}
              >
                <item.icon className="dc-navitem__icon" />
                <span className="dc-navitem__label">{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </div>

      <button
        className="dc-sidebar__toggle"
        onClick={() => void setSetting("ui.sidebar.collapsed", collapsed ? "0" : "1")}
        title={collapsed ? t("Sidebar ausklappen") : t("Sidebar einklappen")}
      >
        {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
        <span className="dc-navitem__label">{t("Einklappen")}</span>
        {!collapsed && <SeasonCorner />}
      </button>
    </nav>
  );
}
