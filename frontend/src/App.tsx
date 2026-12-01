import { Routes, Route } from "react-router-dom";
import AppShell from "@/components/AppShell";
import Overview from "@/pages/Overview";
import Clients from "@/pages/Clients";
import Payments from "@/pages/Payments";
import Finance from "@/pages/Finance";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Overview />} />
        <Route path="/cadastros" element={<Clients />} />
        <Route path="/pagamentos" element={<Payments />} />
        <Route path="/financeiro" element={<Finance />} />
        <Route path="*" element={<Overview />} />
      </Route>
    </Routes>
  );
}
