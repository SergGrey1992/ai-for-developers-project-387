import { Route, Routes } from "react-router-dom";

import { BookingPage } from "./pages/BookingPage";
import { LandingPage } from "./pages/LandingPage";
import { OwnerPage } from "./pages/OwnerPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/booking" element={<BookingPage />} />
      <Route path="/owner" element={<OwnerPage />} />
    </Routes>
  );
}
