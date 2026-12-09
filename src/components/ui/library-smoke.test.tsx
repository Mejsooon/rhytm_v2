import { render, screen } from "@testing-library/react";
import { Bar, BarChart } from "recharts";
import { describe, expect, it, vi } from "vitest";
import { Alert, AlertDescription, AlertTitle } from "./alert";
import { Badge } from "./badge";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./card";
import { ChartContainer } from "./chart";
import { Checkbox } from "./checkbox";
import { ContributionGraph, ContributionGraphBlock, ContributionGraphCalendar } from "./contribution-graph";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { Empty, EmptyHeader, EmptyTitle } from "./empty";
import { Item, ItemContent, ItemTitle } from "./item";
import { NumberTicker } from "./number-ticker";
import { Progress } from "./progress";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { Select, SelectTrigger, SelectValue } from "./select";
import { Separator } from "./separator";
import { Sidebar, SidebarContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider } from "./sidebar";
import { Skeleton } from "./skeleton";
import { Switch } from "./switch";
import { Table, TableBody, TableCell, TableRow } from "./table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";
import { Timeline, TimelineContent, TimelineHeader, TimelineItem, TimelineTitle } from "./timeline";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

// jsdom nie ma matchMedia (useIsMobile w Sidebar) ani IntersectionObservera (useInView w NumberTicker)
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// Test dymny: komponenty bibliotek (shadcn, Kibo, Magic UI) renderują się w jsdom
describe("ui — komponenty bibliotek", () => {
  it("proste komponenty shadcn", () => {
    render(
      <>
        <Card>
          <CardHeader>
            <CardTitle>Karta</CardTitle>
            <CardAction>
              <Badge>+2</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <Progress value={40} aria-label="Postęp" />
          </CardContent>
        </Card>
        <Button variant="outline" size="sm">Przycisk</Button>
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Pusto</EmptyTitle>
          </EmptyHeader>
        </Empty>
        <Skeleton data-testid="szkielet" />
        <Separator />
        <Table>
          <TableBody>
            <TableRow>
              <TableCell>Komórka</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </>,
    );
    expect(screen.getByText("Karta")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Postęp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Przycisk" })).toBeInTheDocument();
    expect(screen.getByText("Pusto")).toBeInTheDocument();
    expect(screen.getByTestId("szkielet")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Komórka" })).toBeInTheDocument();
  });

  it("kontrolki formularza shadcn", () => {
    render(
      <>
        <Checkbox aria-label="Zrobione" />
        <RadioGroup defaultValue="a" aria-label="Wybór">
          <RadioGroupItem value="a" aria-label="A" />
          <RadioGroupItem value="b" aria-label="B" />
        </RadioGroup>
        <ToggleGroup type="single" defaultValue="dzis" aria-label="Kiedy">
          <ToggleGroupItem value="dzis">Dziś</ToggleGroupItem>
          <ToggleGroupItem value="jutro">Jutro</ToggleGroupItem>
        </ToggleGroup>
        <Select>
          <SelectTrigger aria-label="Godzina">
            <SelectValue placeholder="Wybierz" />
          </SelectTrigger>
        </Select>
      </>,
    );
    expect(screen.getByRole("checkbox", { name: "Zrobione" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "A" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Dziś" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Godzina" })).toBeInTheDocument();
  });

  it("nakładki shadcn: Tooltip", () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>Ikona</TooltipTrigger>
          <TooltipContent>Dymek</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(screen.getByRole("tooltip")).toHaveTextContent("Dymek");
  });

  it("Sidebar z menu", () => {
    render(
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive>Dziś</SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
        </Sidebar>
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "Dziś" })).toHaveAttribute("data-active", "true");
  });

  it("ChartContainer z wykresem słupkowym (recharts)", () => {
    // jsdom nie liczy układu: ResponsiveContainer dostaje wymiary z zamockowanego getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 320, height: 200 } as DOMRect);
    const { container } = render(
      <ChartContainer config={{ h: { label: "Godziny", color: "var(--chart-1)" } }} initialDimension={{ width: 320, height: 200 }}>
        <BarChart data={[{ d: "pn", h: 2 }, { d: "wt", h: 3 }]}>
          <Bar dataKey="h" fill="var(--color-h)" isAnimationActive={false} />
        </BarChart>
      </ChartContainer>,
    );
    expect(container.querySelector("[data-slot=chart]")).toBeInTheDocument();
    expect(container.querySelector(".recharts-wrapper")).toBeInTheDocument();
    expect(container.querySelector("style")?.textContent).toContain("--color-h: var(--chart-1)");
    vi.restoreAllMocks();
  });

  it("Kibo Contribution Graph rysuje dni", () => {
    const data = [
      { date: "2026-12-01", count: 1, level: 1 },
      { date: "2026-12-02", count: 0, level: 0 },
      { date: "2026-12-03", count: 3, level: 3 },
    ];
    const { container } = render(
      <ContributionGraph data={data}>
        <ContributionGraphCalendar>
          {({ activity, dayIndex, weekIndex }) => (
            <ContributionGraphBlock activity={activity} dayIndex={dayIndex} weekIndex={weekIndex} />
          )}
        </ContributionGraphCalendar>
      </ContributionGraph>,
    );
    expect(container.querySelectorAll("rect")).toHaveLength(3);
  });

  it("Magic UI NumberTicker od razu pokazuje wartość końcową w formacie pl-PL", () => {
    render(<NumberTicker value={1.5} decimalPlaces={1} data-testid="liczba" />);
    expect(screen.getByTestId("liczba")).toHaveTextContent("1,5");
    expect(screen.getByTestId("liczba")).not.toHaveClass("text-black");
  });

  it("NumberTicker przy ograniczonym ruchu od razu wpisuje nową wartość", () => {
    const ruch = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));
    const { rerender } = render(<NumberTicker value={430} format={(v) => `${Math.floor(v / 60)}:${String(Math.round(v) % 60).padStart(2, "0")}`} data-testid="sen" />);
    expect(screen.getByTestId("sen")).toHaveTextContent("7:10");
    rerender(<NumberTicker value={450} format={(v) => `${Math.floor(v / 60)}:${String(Math.round(v) % 60).padStart(2, "0")}`} data-testid="sen" />);
    expect(screen.getByTestId("sen")).toHaveTextContent("7:30");
    vi.stubGlobal("matchMedia", ruch);
  });

  it("Tabs, Switch, Textarea i Calendar (po polsku, tydzień od poniedziałku)", () => {
    render(
      <>
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">Pierwsza</TabsTrigger>
            <TabsTrigger value="b">Druga</TabsTrigger>
          </TabsList>
          <TabsContent value="a">Treść A</TabsContent>
        </Tabs>
        <Switch aria-label="Przypomnij" defaultChecked />
        <Textarea aria-label="Notatka" />
        <Calendar mode="single" month={new Date(2026, 11, 1)} />
      </>,
    );
    expect(screen.getByRole("tab", { name: "Pierwsza" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Treść A")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Przypomnij" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Notatka" })).toBeInTheDocument();
    expect(screen.getByText(/grudzień 2026/i)).toBeInTheDocument();
    expect(document.querySelector("[data-slot=calendar] th")).toHaveTextContent(/^pn$/);
  });

  it("Alert, Item, DropdownMenu i Timeline (Sport)", () => {
    render(
      <>
        <Alert>
          <AlertTitle>Uwaga</AlertTitle>
          <AlertDescription>Opis</AlertDescription>
        </Alert>
        <Item>
          <ItemContent>
            <ItemTitle>Pozycja</ItemTitle>
          </ItemContent>
        </Item>
        <DropdownMenu open>
          <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Wznów</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Timeline>
          <TimelineItem step={1}>
            <TimelineHeader>
              <TimelineTitle>Rozgrzewka</TimelineTitle>
            </TimelineHeader>
            <TimelineContent>Opis kroku</TimelineContent>
          </TimelineItem>
        </Timeline>
      </>,
    );
    expect(screen.getByRole("alert", { hidden: true })).toHaveTextContent("Uwaga");
    expect(screen.getByText("Pozycja")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Wznów" })).toBeInTheDocument();
    expect(screen.getByText("Rozgrzewka")).toBeInTheDocument();
  });
});
