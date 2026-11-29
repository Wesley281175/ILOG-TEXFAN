"use client";

import { NavBar2 } from "@/app/components/nav-bar";
import { ModeToggle } from "@/app/dark-mode";
import { useSupabaseAuth } from "@/app/sesssionProviders";
import { useRouter } from "next/navigation";
import { LayoutDashboard } from "lucide-react";

function NavBarHeader() {
  const { user, loading } = useSupabaseAuth();
  const { push } = useRouter();

  return (
    <div>
      <NavBar2
        isSticky={false}
        leftAddon={<ModeToggle />}
        domain={{
          name: "ILOG | Inteligência de Logística Integrada | TEXFAN",
          logo: <LayoutDashboard />,
        }}
        authLinks={{
          register: {
            isVisible: !loading && !user,
            onClick: () => push("/register"),
          },
          login: {
            variant: user ? "default" : "ghost",
            text: user ? "Abrir painel" : "Entrar",
            onClick: () => push(user ? "/dashboard" : "/login"),
          },
        }}
      />
    </div>
  );
}

export default NavBarHeader;
