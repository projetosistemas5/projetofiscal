import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Store,
  Network,
  Plug,
  Users,
  FileText,
  FileCheck2,
  FileX2,
  AlertTriangle,
  Settings2,
  ShieldCheck,
  KeyRound,
  SlidersHorizontal,
  ScrollText,
  Cog,
} from "lucide-react";

export interface ItemNavegacao {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Etapa 1: so o Dashboard tem conteudo real - o restante e placeholder. */
  implementado: boolean;
}

export interface SecaoNavegacao {
  titulo: string;
  itens: ItemNavegacao[];
}

/**
 * Fonte unica da estrutura de navegacao da sidebar (Etapa 1 do painel
 * administrativo, pedido secao 4). Usada tanto para renderizar o menu
 * quanto para resolver o titulo da pagina atual na topbar.
 */
export const NAVEGACAO: SecaoNavegacao[] = [
  {
    titulo: "Visão geral",
    itens: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, implementado: true }],
  },
  {
    titulo: "Cadastros",
    itens: [
      { label: "Estabelecimentos", href: "/estabelecimentos", icon: Store, implementado: true },
      { label: "Grupos empresariais", href: "/grupos-empresariais", icon: Network, implementado: true },
      { label: "Sistemas integrados", href: "/sistemas-integrados", icon: Plug, implementado: true },
      { label: "Usuários", href: "/usuarios", icon: Users, implementado: false },
    ],
  },
  {
    titulo: "Operação fiscal",
    itens: [
      { label: "Documentos fiscais", href: "/documentos", icon: FileText, implementado: true },
      { label: "Emissões", href: "/emissoes", icon: FileCheck2, implementado: true },
      { label: "Cancelamentos", href: "/cancelamentos", icon: FileX2, implementado: true },
      { label: "Rejeições e erros", href: "/rejeicoes", icon: AlertTriangle, implementado: true },
    ],
  },
  {
    titulo: "Configurações",
    itens: [
      { label: "Configurações fiscais", href: "/configuracoes-fiscais", icon: Settings2, implementado: false },
      { label: "Certificados digitais", href: "/certificados", icon: ShieldCheck, implementado: false },
      { label: "CSC e credenciais", href: "/csc-credenciais", icon: KeyRound, implementado: false },
      { label: "Parâmetros de emissão", href: "/parametros-emissao", icon: SlidersHorizontal, implementado: false },
    ],
  },
  {
    titulo: "Sistema",
    itens: [
      { label: "Logs e eventos", href: "/logs-eventos", icon: ScrollText, implementado: false },
      { label: "Configurações gerais", href: "/configuracoes-gerais", icon: Cog, implementado: false },
    ],
  },
];

export function tituloDaPagina(pathname: string): string {
  for (const secao of NAVEGACAO) {
    for (const item of secao.itens) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        return item.label;
      }
    }
  }
  return "Painel administrativo";
}
