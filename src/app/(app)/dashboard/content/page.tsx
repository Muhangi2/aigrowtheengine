import { redirect } from "next/navigation";

/** The Content section became Pages. Kept so old links still work. */
export default function ContentPage() {
  redirect("/dashboard/pages");
}
