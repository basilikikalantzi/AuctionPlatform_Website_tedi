import { useEffect, useState } from "react";
import { unreadCount } from "@/api/messages";
// import { api } from "./index"
export default function MailBadge() {
  const [n, setN] = useState(0);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const c = await unreadCount();
        if (active) setN(c);
      } catch {
        /* ignore */
      }
    };
    tick();
    const id = setInterval(tick, 20000); // κάθε 20s
    return () => { active = false; clearInterval(id); };
  }, []);

  return (
    <a href="/messages" className="relative inline-flex items-center gap-1">
      <span>Messages</span>
      {n > 0 && (
        <span className="inline-flex items-center justify-center text-xs min-w-5 h-5 px-1 rounded-full bg-red-600 text-white">
          {n}
        </span>
      )}
    </a>
  );
}
