/*
 * /styleguide: every component, state and token in one place, in light, dark and right-to-left.
 *
 * A developer reference, not product UI: it exists only in development builds (or when
 * VITE_SHOW_STYLEGUIDE=true), so its sample text is plain English instead of i18next keys.
 */
import {
  CircleCheckIcon,
  EllipsisIcon,
  FolderOpenIcon,
  InfoIcon,
  OctagonXIcon,
  PlusIcon,
  TriangleAlertIcon,
  UploadIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { BridgeLine } from '@/components/brand/BridgeLine';
import { Emblem } from '@/components/brand/Emblem';
import { Seal } from '@/components/brand/Seal';
import { FormField } from '@/components/form/FormField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { CONTRAST_PAIRS, pairRatio } from '@/styles/contrast';
import { readTokens, TOKEN_GROUPS } from '../tokens';

const SECTIONS = [
  ['colour', 'Colour'],
  ['contrast', 'Contrast'],
  ['type', 'Type'],
  ['space', 'Space and shape'],
  ['buttons', 'Buttons'],
  ['badges', 'Status badges'],
  ['forms', 'Forms'],
  ['alerts', 'Alerts'],
  ['table', 'Table'],
  ['overlays', 'Dialogs and menus'],
  ['tabs', 'Tabs'],
  ['states', 'Loading, empty and error'],
  ['signature', 'Signature'],
] as const;

function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-6 flex-col gap-5">
      <div className="flex max-w-prose flex-col gap-1">
        <h2 id={`${id}-title`} className="type-heading">
          {title}
        </h2>
        {intro && <p className="type-body text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="type-small text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/**
 * Light/dark and direction for the whole document, so dialogs and menus (rendered outside this
 * page) follow too. Restores the previous settings when you leave the page.
 */
function usePreviewSettings() {
  const root = document.documentElement;
  const [dark, setDarkState] = useState(() => root.classList.contains('dark'));
  const [rtl, setRtlState] = useState(() => root.dir === 'rtl');
  // Token values change with the theme, so they are read again after each switch.
  const [tokens, setTokens] = useState(readTokens);

  useEffect(() => {
    const before = { dark: root.classList.contains('dark'), dir: root.dir };
    return () => {
      root.classList.toggle('dark', before.dark);
      root.dir = before.dir;
    };
  }, [root]);

  const setDark = (value: boolean) => {
    root.classList.toggle('dark', value);
    setDarkState(value);
    setTokens(readTokens());
  };

  const setRtl = (value: boolean) => {
    root.dir = value ? 'rtl' : 'ltr';
    setRtlState(value);
  };

  return { dark, setDark, rtl, setRtl, tokens };
}

function Toggle({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [string, string];
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border bg-card p-0.5">
      {options.map((option, index) => {
        const pressed = value === (index === 1);
        return (
          <Button
            key={option}
            size="sm"
            variant={pressed ? 'secondary' : 'ghost'}
            aria-pressed={pressed}
            onClick={() => onChange(index === 1)}
          >
            {option}
          </Button>
        );
      })}
    </div>
  );
}

function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="size-11 shrink-0 rounded-md border"
        style={{ backgroundColor: `var(--${name})` }}
      />
      <div className="min-w-0">
        <p className="type-small font-semibold">{name}</p>
        <p className="type-caption type-figures text-muted-foreground">{value}</p>
      </div>
    </div>
  );
}

const CASES = [
  {
    number: '1023/2026',
    title: 'Recovery suit, Gulberg flat',
    court: 'Civil Courts, Lahore',
    status: ['Open', 'success'],
    hearing: '12 Dec 2026',
  },
  {
    number: '0987/2026',
    title: 'Partition of family land',
    court: 'Civil Courts, Sheikhupura',
    status: ['Hearing postponed', 'warning'],
    hearing: '9 Jan 2027',
  },
  {
    number: '0412/2025',
    title: 'Company registration objection',
    court: 'Lahore High Court',
    status: ['On hold', 'secondary'],
    hearing: 'None set',
  },
  {
    number: '0201/2025',
    title: 'Guardianship petition',
    court: 'Family Court, Lahore',
    status: ['Closed', 'outline'],
    hearing: 'None set',
  },
] as const;

export function StyleguidePage() {
  const { dark, setDark, rtl, setRtl, tokens } = usePreviewSettings();
  const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 12));

  return (
    <div className="flex flex-col gap-14">
      <meta name="robots" content="noindex" />

      <header className="flex flex-col gap-5">
        <div className="flex max-w-prose flex-col gap-2">
          <h1 className="type-title">CaseBridge design system</h1>
          <p className="type-lead text-muted-foreground">
            Engraved minimalism, from the CaseBridge Brand Guidelines v1.0: Soft Gold on Dark Grey,
            Inkstone on warm White, Fraunces for headings and Inter for everything used.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Toggle label="Theme" options={['Light', 'Dark']} value={dark} onChange={setDark} />
          <Toggle
            label="Direction"
            options={['Left to right', 'Right to left']}
            value={rtl}
            onChange={setRtl}
          />
        </div>
        <nav aria-label="Sections">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 type-small">
            {SECTIONS.map(([id, title]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-primary underline underline-offset-4">
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <Section
        id="colour"
        title="Colour"
        intro="Use the token classes (bg-primary, text-muted-foreground, bg-success-muted…), never hex values or Tailwind's palette, so dark mode keeps working."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {TOKEN_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-4">
              <div>
                <h3 className="type-subheading">{group.title}</h3>
                <p className="type-small text-muted-foreground">{group.note}</p>
              </div>
              <div className="flex flex-col gap-3">
                {group.tokens.map((name) => (
                  <Swatch key={name} name={name} value={tokens[name] ?? ''} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="contrast"
        title="Contrast"
        intro="Every pairing the components use, checked against WCAG 2.2 AA in this theme: 4.5:1 for text, 3:1 for field borders and the focus ring. The same list runs as a test, so a token change that breaks one fails the build."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Pairing</TableHead>
              <TableHead>Sample</TableHead>
              <TableHead className="text-end">Ratio</TableHead>
              <TableHead>Result</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {CONTRAST_PAIRS.map((pair) => {
              const ratio = tokens[pair.foreground] ? pairRatio(pair, tokens) : 0;
              const passes = ratio >= pair.minimum;
              return (
                <TableRow key={pair.label}>
                  <TableCell>{pair.label}</TableCell>
                  <TableCell>
                    <span
                      className="rounded-sm border px-2 py-0.5 type-small"
                      style={{
                        color: `var(--${pair.foreground})`,
                        backgroundColor: `var(--${pair.background})`,
                      }}
                    >
                      Aa 1023
                    </span>
                  </TableCell>
                  <TableCell className="text-end type-figures">
                    {ratio.toFixed(2)} : 1{' '}
                    <span className="text-muted-foreground">(min {pair.minimum})</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={passes ? 'success' : 'destructive'}>
                      {passes ? 'Passes' : 'Fails'}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>

      <Section
        id="type"
        title="Type"
        intro="Fraunces speaks (every heading), Inter works (everything tapped, typed or read in a flow), Noto Naskh Arabic carries Urdu text and Noto Nastaliq Urdu its display lines, with taller lines for both. Use the type-* classes, not raw text sizes."
      >
        <div className="flex flex-col divide-y rounded-xl border bg-card">
          {(
            [
              ['type-display', '48 / 56 (36 on phones). Public pages only', 'Family law in Lahore'],
              [
                'type-title',
                '36 / 44 (28 on phones). One per page, the h1',
                'Recovery suit, Gulberg flat',
              ],
              ['type-heading', '24 / 32. Sections (h2)', 'Next hearing'],
              [
                'type-subheading',
                '21 / 28. Groups inside a section (h3)',
                'Documents we still need',
              ],
              [
                'type-lead',
                '18 / 28. The sentence that sums up a page',
                'Wednesday 12 December 2026, 10:30, Court Room 4, Civil Courts Lahore.',
              ],
              [
                'type-body',
                '16 / 24. Running text and form fields',
                'The court asked for the original sale deed. Upload a clear photo of each page, or bring the papers to the office before the hearing.',
              ],
              [
                'type-small',
                '14 / 20. Supporting text, table cells',
                'Uploaded 3 days ago by the case team.',
              ],
              [
                'type-caption',
                '12 / 16. Only for timestamps and fine print',
                'Times are shown in Pakistan time.',
              ],
            ] as const
          ).map(([style, spec, sample]) => (
            <div key={style} className="grid gap-1 p-4 md:grid-cols-[12rem_1fr] md:gap-6">
              <div>
                <p className="type-small font-semibold">{style}</p>
                <p className="type-caption text-muted-foreground">{spec}</p>
              </div>
              <p className={`${style} max-w-prose`}>{sample}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="type-subheading">Characters that must not be confused</h3>
              </CardTitle>
              <CardDescription>Use type-figures where numbers line up in columns.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="type-heading tracking-wide">I l 1 | O 0 | 5 S | 8 B</p>
              <p className="type-body type-figures">Case 1023/2026</p>
              <p className="type-body type-figures">CNIC 35202-0000000-0 (made up)</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="type-subheading">Urdu</h3>
              </CardTitle>
              <CardDescription>
                Sample only. Urdu product text needs a review by a person who reads Urdu.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p lang="ur" dir="rtl" className="type-lead">
                آپ کے مقدمے کی اگلی سماعت ۱۲ دسمبر کو ہے۔
              </p>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section
        id="space"
        title="Space and shape"
        intro="A 4px grid. Inside a component use gap-2 to gap-4; between groups gap-6; between page sections gap-10 to gap-14. Text columns stay under 65 characters (max-w-prose). Radii grow with the size of the thing."
      >
        <div className="flex flex-wrap items-end gap-4">
          {[1, 2, 3, 4, 6, 8, 10, 14].map((step) => (
            <div key={step} className="flex flex-col items-center gap-1">
              <span className="block bg-primary" style={{ width: step * 4, height: step * 4 }} />
              <span className="type-caption text-muted-foreground">
                {step} = {step * 4}px
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          {(
            [
              ['rounded-sm', 'Badges, 4px'],
              ['rounded-lg', 'Buttons and fields, 8px'],
              ['rounded-xl', 'Cards and dialogs, 11px'],
            ] as const
          ).map(([radius, label]) => (
            <div key={radius} className="flex flex-col items-center gap-2">
              <span className={`block size-16 border-2 border-primary bg-secondary ${radius}`} />
              <span className="type-caption text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="buttons"
        title="Buttons"
        intro="One primary action per view. Solid red only for the final 'yes' in a confirmation; row actions that start something risky use the soft red. Name the action: 'Send invite', not 'Submit'."
      >
        <Specimen label="Variants">
          <Button>Save changes</Button>
          <Button variant="secondary">Add a note</Button>
          <Button variant="outline">Download</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="link">View all hearings</Button>
          <Button variant="destructive-soft">Deactivate</Button>
          <Button variant="destructive">Yes, deactivate</Button>
        </Specimen>
        <Specimen label="Sizes: xs 28px, sm 32px, default 36px, lg 44px (the main action on phones)">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Book a consultation</Button>
          <Button size="icon" variant="outline" aria-label="Add a task">
            <PlusIcon />
          </Button>
        </Specimen>
        <Specimen label="States">
          <Button data-icon="inline-start">
            <UploadIcon /> Upload document
          </Button>
          <Button disabled>
            <Spinner /> Saving…
          </Button>
          <Button disabled variant="outline">
            Not available
          </Button>
        </Specimen>
      </Section>

      <Section
        id="badges"
        title="Status badges"
        intro="Square-cornered, like an ink stamp. The word carries the meaning; the colour only helps."
      >
        <Specimen label="Variants and what they mean">
          <Badge variant="success">Active</Badge>
          <Badge variant="info">Invited</Badge>
          <Badge variant="signal">Hearing postponed</Badge>
          <Badge variant="destructive">Rejected</Badge>
          <Badge variant="secondary">On hold</Badge>
          <Badge variant="outline">Deactivated</Badge>
          <Badge>New</Badge>
        </Specimen>
      </Section>

      <Section
        id="forms"
        title="Forms"
        intro="Labels always visible above the field. Errors appear under the field, in words, and are read out by screen readers. Fields are 36px tall with 16px text on phones, so iOS doesn't zoom in."
      >
        <div className="grid gap-8 md:grid-cols-2">
          <FieldGroup>
            <FormField label="Full name" defaultValue="Ayesha Siddiqui" dir="auto" />
            <FormField
              label="Phone (optional)"
              description="Used only for hearing reminders."
              type="tel"
            />
            <FormField
              label="Email"
              type="email"
              defaultValue="ayesha@"
              error={{ type: 'manual', message: 'validation.email' }}
            />
            <FormField label="Case number" defaultValue="1023/2026" disabled />
            <Field>
              <FieldLabel htmlFor="sg-facts">Short facts</FieldLabel>
              <Textarea
                id="sg-facts"
                defaultValue="The landlord has not returned the security deposit since March."
              />
            </Field>
          </FieldGroup>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="sg-type">Case type (native select, best on phones)</FieldLabel>
              <NativeSelect id="sg-type" defaultValue="property">
                <NativeSelectOption value="family">Family</NativeSelectOption>
                <NativeSelectOption value="property">Property</NativeSelectOption>
                <NativeSelectOption value="corporate">Corporate</NativeSelectOption>
                <NativeSelectOption value="criminal">Criminal</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="sg-court">Court</FieldLabel>
              <Select defaultValue="civil-lahore">
                <SelectTrigger id="sg-court" className="w-full">
                  <SelectValue placeholder="Choose a court" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="civil-lahore">Civil Courts, Lahore</SelectItem>
                  <SelectItem value="lhc">Lahore High Court</SelectItem>
                  <SelectItem value="family-lahore">Family Court, Lahore</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="sg-shared" defaultChecked />
              <FieldLabel htmlFor="sg-shared">Share this document with the client</FieldLabel>
            </Field>
            <RadioGroup defaultValue="in-person" aria-label="Consultation">
              <Field orientation="horizontal">
                <RadioGroupItem value="in-person" id="sg-in-person" />
                <FieldLabel htmlFor="sg-in-person">In person at the office</FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <RadioGroupItem value="online" id="sg-online" />
                <FieldLabel htmlFor="sg-online">Online video call</FieldLabel>
              </Field>
            </RadioGroup>
            <div className="flex flex-col gap-2">
              <p className="type-small font-medium">Hearing date</p>
              <Calendar
                mode="single"
                selected={date}
                onSelect={setDate}
                defaultMonth={date}
                className="w-fit rounded-lg border bg-card"
              />
            </div>
          </FieldGroup>
        </div>
      </Section>

      <Section
        id="alerts"
        title="Alerts"
        intro="For messages about the whole page or form. Say what happened and what to do next."
      >
        <div className="grid gap-3 md:grid-cols-2">
          <Alert>
            <InfoIcon />
            <AlertTitle>Office closed on 25 December</AlertTitle>
            <AlertDescription>Consultations resume on 26 December.</AlertDescription>
          </Alert>
          <Alert variant="info">
            <InfoIcon />
            <AlertTitle>Times are in Pakistan time</AlertTitle>
            <AlertDescription>Hearing times follow the court's schedule.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <CircleCheckIcon />
            <AlertTitle>Invite sent</AlertTitle>
            <AlertDescription>
              Bilal Ahmed will get an email with a link to set a password.
            </AlertDescription>
          </Alert>
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>Hearing postponed</AlertTitle>
            <AlertDescription>
              The new date is 9 January 2027. The client has been emailed.
            </AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <OctagonXIcon />
            <AlertTitle>The file could not be uploaded</AlertTitle>
            <AlertDescription>
              It is larger than 10 MB. Upload a smaller PDF or photo.
            </AlertDescription>
          </Alert>
        </div>
      </Section>

      <Section
        id="table"
        title="Table"
        intro="For lists people scan: cases, tasks, logs. Numbers use tabular figures; every status is a badge with a word; row actions sit in a menu at the end of the row."
      >
        <Table>
          <TableCaption>Cases assigned to you (sample data)</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Case</TableHead>
              <TableHead>Title</TableHead>
              <TableHead className="hidden md:table-cell">Court</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden sm:table-cell">Next hearing</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {CASES.map((row) => (
              <TableRow key={row.number}>
                <TableCell className="type-figures">
                  <bdi>{row.number}</bdi>
                </TableCell>
                <TableCell className="font-medium">{row.title}</TableCell>
                <TableCell className="hidden md:table-cell">{row.court}</TableCell>
                <TableCell>
                  <Badge variant={row.status[1]}>{row.status[0]}</Badge>
                </TableCell>
                <TableCell className="hidden type-figures sm:table-cell">
                  <bdi>{row.hearing}</bdi>
                </TableCell>
                <TableCell className="text-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Actions for ${row.number}`}
                      >
                        <EllipsisIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>Open case</DropdownMenuItem>
                      <DropdownMenuItem>Add a hearing</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive">Close case</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section
        id="overlays"
        title="Dialogs and menus"
        intro="A dialog for a short task, a confirmation for anything risky, a sheet for side panels and the phone menu, a toast for a brief 'saved'."
      >
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open a dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Request a document</DialogTitle>
                <DialogDescription>
                  The client will see this on their checklist and get an email.
                </DialogDescription>
              </DialogHeader>
              <FormField label="Document" defaultValue="CNIC copy" />
              <DialogFooter>
                <Button>Send request</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive-soft">Deactivate a user</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Deactivate Bilal Ahmed?</AlertDialogTitle>
                <AlertDialogDescription>
                  They will be signed out at once and cannot sign in until an Admin reactivates
                  them. Nothing is deleted.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive">Yes, deactivate</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Open a side panel</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Hearing history</SheetTitle>
                <SheetDescription>Every date change is kept, with the reason.</SheetDescription>
              </SheetHeader>
              <ol className="flex flex-col gap-3 px-4 type-small">
                <li>12 Dec 2026: adjourned, the judge was on leave.</li>
                <li>9 Jan 2027: arguments.</li>
              </ol>
            </SheetContent>
          </Sheet>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Open a menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Download</DropdownMenuItem>
              <DropdownMenuItem>Share with client</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Mark as internal</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button variant="outline" onClick={() => toast.success('Changes saved')}>
            Show a toast
          </Button>
        </div>
      </Section>

      <Section id="tabs" title="Tabs" intro="For sections of one record, such as a case.">
        <Tabs defaultValue="overview" className="max-w-xl">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="type-body">
            Recovery suit before the Civil Courts, Lahore. Next hearing on 12 December 2026.
          </TabsContent>
          <TabsContent value="timeline" className="type-body">
            Filed on 3 March 2026. First hearing held on 14 April 2026.
          </TabsContent>
          <TabsContent value="documents" className="type-body">
            4 shared with the client, 2 internal.
          </TabsContent>
        </Tabs>
      </Section>

      <Section
        id="states"
        title="Loading, empty and error"
        intro="Every list or panel that loads data shows all four states: loading, empty, error and content."
      >
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="type-subheading">Loading</h3>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p role="status" className="sr-only">
                Loading documents…
              </p>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-2/3" />
            </CardContent>
          </Card>
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderOpenIcon />
              </EmptyMedia>
              <EmptyTitle>No documents yet</EmptyTitle>
              <EmptyDescription>
                Ask the client for what the case needs; they can upload from their phone.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm">Request a document</Button>
            </EmptyContent>
          </Empty>
          <Card>
            <CardHeader>
              <CardTitle>
                <h3 className="type-subheading">Error</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div role="alert" className="flex flex-col items-start gap-3">
                <p className="type-body">
                  The documents could not be loaded. Check your connection and try again.
                </p>
                <Button variant="outline" size="sm">
                  Try again
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section
        id="signature"
        title="Signature"
        intro="The Bridge-Shield, the Bridge Line and the seal. Soft Gold strokes on dark fields, Dark Grey on light. The line always spans its container, never carries text, and appears once between sections."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="dark flex flex-col items-center gap-6 bg-background p-8 text-foreground">
            <Emblem draw className="w-16 text-metal" />
            <p className="type-wordmark text-xl">CaseBridge</p>
            <BridgeLine />
          </div>
          <div className="flex flex-col items-center gap-6 border bg-card p-8">
            <Seal words="CaseBridge • Client portal" className="w-44" />
            <BridgeLine dense />
          </div>
        </div>
      </Section>
    </div>
  );
}
