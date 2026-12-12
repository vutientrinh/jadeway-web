import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { SearchInput } from "../../../components/ui/search-input";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

/**
 * Search form; submitting goes to `/search?q=`. Without `initialQuery` it mirrors the current
 * `/search?q=` (the shopper header's box shows what the results page is for, and clears
 * elsewhere), so the results page needs no second search box.
 */
export function SearchBar({
  initialQuery,
  id = "store-search",
  landmarkLabel = "Shop search",
  inputLabel = "Search products",
}: {
  initialQuery?: string;
  id?: string;
  landmarkLabel?: string;
  inputLabel?: string;
}) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const urlQuery = pathname === "/search" ? (params.get("q") ?? "") : "";
  const [q, setQ] = useState(initialQuery ?? urlQuery);
  // Follow the URL when it changes (back/forward, a category link), keeping what the user types.
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  if (initialQuery === undefined && seenUrlQuery !== urlQuery) {
    setSeenUrlQuery(urlQuery);
    setQ(urlQuery);
  }
  const navigate = useNavigate();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/search?q=${encodeURIComponent(term)}` : "/search");
  };
  return (
    <form
      role="search"
      aria-label={landmarkLabel}
      onSubmit={submit}
      className="flex gap-2"
    >
      <label htmlFor={id} className="sr-only">
        {inputLabel}
      </label>
      <SearchInput
        id={id}
        value={q}
        onValueChange={setQ}
        placeholder="Search products, e.g. power bank"
        autoComplete="off"
        className="min-w-0"
      />
      <Button
        type="submit"
        leadingIcon={<Search size={16} aria-hidden="true" />}
      >
        Search
      </Button>
    </form>
  );
}
