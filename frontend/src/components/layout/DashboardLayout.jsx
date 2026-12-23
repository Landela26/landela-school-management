import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { Menu } from "lucide-react";

import logo from "../../assets/logo-landela.png";
import Sidebar from "./Sidebar";

/** Grand écran : menu fixe à gauche. Petit écran : menu masqué, ouvert par un bouton. */
function DashboardLayout() {
  const [menuOuvert, setMenuOuvert] = useState(false);
  const boutonMenu = useRef(null);

  const fermer = useCallback(() => {
    setMenuOuvert(false);
    boutonMenu.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOuvert) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") fermer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOuvert, fermer]);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-slate-50 lg:flex-row">
      <header className="flex h-14 shrink-0 items-center gap-3 bg-navy !px-4 text-white lg:hidden">
        <button
          ref={boutonMenu}
          type="button"
          onClick={() => setMenuOuvert(true)}
          aria-label="Ouvrir le menu"
          aria-expanded={menuOuvert}
          aria-controls="menu-principal"
          className="flex h-10 w-10 items-center justify-center rounded-md transition hover:bg-white/10"
        >
          <Menu size={22} />
        </button>
        <img src={logo} alt="" className="h-7 w-7 rounded-md object-contain" />
        <span className="font-display font-bold tracking-tight">LANDELA</span>
      </header>

      {menuOuvert && (
        <div
          onClick={fermer}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}
      <Sidebar ouvert={menuOuvert} onClose={fermer} />

      <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto border border-slate-200 bg-white !p-2 shadow-sm">
        <Outlet />
      </main>
    </div>
  );
}

export default DashboardLayout;
