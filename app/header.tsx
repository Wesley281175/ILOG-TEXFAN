"use client";

import Link from "next/link";
import { useSupabaseAuth } from "./sesssionProviders";

const Header = () => {
  const { user, client, loading } = useSupabaseAuth();

  const handleLogout = async () => {
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (!error) window.location.href = "/login?signout=true";
  };

  return (
    <header className="bg-white h-20">
      <nav className="h-full flex justify-between container items-center">
        <div>
          <Link href="/" className="text-ct-dark-600 text-2xl font-semibold">
            ILOG TEXFAN
          </Link>
        </div>
        <ul className="flex items-center space-x-4">
          <li>
            <Link href="/" className="text-ct-dark-600">
              Home
            </Link>
          </li>
          {!loading && !user && (
            <li>
              <Link href="/register" className="text-ct-dark-600">
                Criar conta
              </Link>
            </li>
          )}
          {user ? (
            <>
              <li className="ml-4">
                <Link href="/dashboard">Painel</Link>
              </li>
              <li className="ml-4">
                <button type="button" onClick={handleLogout}>
                  Sair
                </button>
              </li>
            </>
          ) : (
            !loading && (
              <li className="ml-4">
                <Link href="/login">Entrar</Link>
              </li>
            )
          )}
        </ul>
      </nav>
    </header>
  );
};

export default Header;
