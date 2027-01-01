import { createFileRoute } from "@tanstack/react-router";
import { Observatory } from "@/components/iss/observatory";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <Observatory />;
}
