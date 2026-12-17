import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "./badge";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./card";
import { Checkbox } from "./checkbox";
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

// Test dymny: komponenty bibliotek (shadcn, Magic UI) renderują się w jsdom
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
});
