import type { ColumnDef } from "@tanstack/react-table";
import {
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { useId, useState } from "react";
import { DataTable } from "../components/DataTable";
import { DropdownMenu } from "../components/DropdownMenu";
import { PopoverPanel } from "../components/PopoverPanel";
import { SearchCombobox } from "../components/SearchCombobox";
import { QueueTabs } from "../components/QueueTabs";
import { Button, IconButton } from "../components/ui/button";
import type { ButtonVariant } from "../components/ui/button-styles";
import { Checkbox } from "../components/ui/checkbox";
import { Field } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { Radio } from "../components/ui/radio";
import { SearchInput } from "../components/ui/search-input";
import { SegmentedControl } from "../components/ui/segmented-control";
import { Select } from "../components/ui/select";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";

const VARIANTS: ButtonVariant[] = [
  "primary",
  "secondary",
  "soft",
  "ghost",
  "destructive",
  "link",
];
const SIZES = ["sm", "md", "lg"] as const;

interface Row {
  id: string;
  name: string;
  status: string;
  amount: string;
}
const ROWS: Row[] = [
  { id: "1", name: "Lan Phạm", status: "Completed", amount: "1.250.000 ₫" },
  { id: "2", name: "Minh Trần", status: "Pending", amount: "90.000 ₫" },
  { id: "3", name: "Hà Nguyễn", status: "Failed", amount: "4.800.000 ₫" },
];
const COLUMNS: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Customer" },
  { accessorKey: "status", header: "Status" },
  { accessorKey: "amount", header: "Amount", meta: { numeric: true } },
];

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-small font-semibold text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Panel() {
  const [seg, setSeg] = useState("all");
  const [q, setQ] = useState("");
  const [on, setOn] = useState(true);
  const [queue, setQueue] = useState("new");
  const radioName = useId();
  const [sort, setSort] = useState("new");
  const [customer, setCustomer] = useState("lan");
  return (
    <div className="space-y-8 bg-background p-6 text-foreground">
      <Group title="Buttons: variant × size (rest / disabled / loading)">
        <div className="space-y-3">
          {VARIANTS.map((variant) => (
            <div key={variant} className="space-y-2">
              <p className="text-caption text-muted-foreground">{variant}</p>
              <div className="flex flex-wrap items-center gap-3">
                {SIZES.map((size) => (
                  <Button
                    key={size}
                    variant={variant}
                    size={size}
                    leadingIcon={<Plus size={16} />}
                  >
                    {size} Create
                  </Button>
                ))}
                <Button variant={variant} disabled>
                  Disabled
                </Button>
                <Button
                  variant={variant}
                  loading
                  leadingIcon={<Plus size={16} />}
                >
                  Loading
                </Button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {(["ghost", "secondary", "soft"] as const).map((variant) =>
            SIZES.map((size) => (
              <IconButton
                key={`${variant}-${size}`}
                aria-label={`${variant} ${size}`}
                variant={variant}
                size={size}
              >
                <Settings size={16} />
              </IconButton>
            )),
          )}
          <IconButton aria-label="Delete" variant="ghost" loading>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </Group>
      <Group title="Fields (rest, filled, invalid, disabled, read-only)">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" hint="As on your ID.">
            <Input placeholder="Nguyễn Văn A" />
          </Field>
          <Field label="Email" error="Enter a valid email address.">
            <Input defaultValue="lan@" />
          </Field>
          <Field label="Amount">
            <Input
              defaultValue="1.250.000"
              className="text-right tabular-nums"
              trailing="₫"
            />
          </Field>
          <Field label="Search">
            <SearchInput
              placeholder="Search orders"
              value={q}
              onValueChange={setQ}
            />
          </Field>
          <Field label="Status">
            <Select defaultValue="all">
              <option value="all">All</option>
              <option value="paid">Paid</option>
            </Select>
          </Field>
          <Field label="Large (auth, checkout)">
            <Input
              fieldSize="lg"
              placeholder="Phone number"
              leading={<Search />}
            />
          </Field>
          <Field label="Disabled">
            <Input disabled defaultValue="Locked" />
          </Field>
          <Field label="Read-only">
            <Input readOnly defaultValue="ORD-2611-0042" />
          </Field>
          <Field label="Note" hint="Optional" className="sm:col-span-2">
            <Textarea placeholder="Anything we should know?" />
          </Field>
        </div>
      </Group>
      <Group title="Selection">
        <div className="flex flex-wrap items-center gap-6">
          <SegmentedControl
            label="Period"
            value={seg}
            onValueChange={setSeg}
            segments={[
              { value: "all", label: "All" },
              { value: "paid", label: "Paid", count: 12 },
              { value: "open", label: "Open", count: 3 },
            ]}
          />
          <QueueTabs
            label="Order queue"
            noun="order"
            activeKey={queue}
            onSelect={setQueue}
            tabs={[
              { key: "new", label: "New", count: 4 },
              { key: "ship", label: "To ship", count: 11 },
              { key: "done", label: "Done", count: 120 },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <Checkbox label="Unchecked" />
          <Checkbox label="Checked" defaultChecked />
          <Checkbox label="Disabled" disabled />
          <Radio name={radioName} label="Radio A" defaultChecked />
          <Radio name={radioName} label="Radio B" />
          <Switch
            aria-label="Notifications"
            checked={on}
            onCheckedChange={setOn}
          />
          <Switch aria-label="Off" checked={false} onCheckedChange={() => {}} />
        </div>
      </Group>
      <Group title="Menus (open each one)">
        <div className="flex flex-wrap items-center gap-3">
          <DropdownMenu
            label="Row actions"
            items={[
              { label: "Edit", icon: Pencil },
              { label: "Duplicate", icon: Copy },
              { label: "Archive", disabled: true },
              { label: "Delete", icon: Trash2, destructive: true },
            ]}
          />
          <DropdownMenu
            label="Sort by"
            items={[
              {
                label: "Newest first",
                checked: sort === "new",
                group: "Sort",
                onSelect: () => setSort("new"),
              },
              {
                label: "Oldest first",
                checked: sort === "old",
                group: "Sort",
                onSelect: () => setSort("old"),
              },
              {
                label: "Highest amount",
                checked: sort === "amt",
                group: "Sort",
                onSelect: () => setSort("amt"),
              },
              { label: "Export CSV", group: "Data" },
            ]}
          />
          <PopoverPanel
            label="Filters"
            align="start"
            closeOnSelect={false}
            trigger={
              <Button
                variant="secondary"
                className="group"
                trailingIcon={
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="text-muted-foreground transition-transform duration-[120ms] group-data-[state=open]:rotate-180"
                  />
                }
              >
                Filters
              </Button>
            }
          >
            <Checkbox
              className="flex min-h-9 w-full rounded-sm px-2.5 hover:bg-muted"
              label="Completed"
              defaultChecked
            />
            <Checkbox
              className="flex min-h-9 w-full rounded-sm px-2.5 hover:bg-muted"
              label="Pending"
            />
            <Checkbox
              className="flex min-h-9 w-full rounded-sm px-2.5 hover:bg-muted"
              label="Failed"
            />
          </PopoverPanel>
          <div className="w-56">
            <SearchCombobox
              label="Customer"
              value={customer}
              onChange={setCustomer}
              options={[
                { value: "lan", label: "Lan Phạm" },
                { value: "minh", label: "Minh Trần" },
                { value: "ha", label: "Hà Nguyễn" },
              ]}
            />
          </div>
        </div>
      </Group>
      <Group title="Data table (whole row opens, hover, chevron)">
        <DataTable
          data={ROWS}
          columns={COLUMNS}
          total={ROWS.length}
          onRetry={() => {}}
          onRowClick={() => {}}
          searchable={false}
        />
      </Group>
    </div>
  );
}

/** Dev-only gallery at /dev/controls: every control state in light and dark side by side. */
export default function DevControls() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="light" data-testid="panel-light">
        <Panel />
      </div>
      <div className="dark" data-testid="panel-dark">
        <Panel />
      </div>
    </div>
  );
}
