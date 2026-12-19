import ConsoleShell from "./ConsoleShell";
import { requireConsoleHost } from "@/lib/server/requireAdmin";
export const metadata={title:"Creator console",robots:{index:false,follow:false}};
export default async function Layout({children}:{children:React.ReactNode}){
  await requireConsoleHost();
  return <ConsoleShell>{children}</ConsoleShell>;
}

