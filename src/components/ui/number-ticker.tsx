"use client"

// rhytm: serwer i pierwszy render pokazują wartość końcową (bez skoku od 0 i bez rozjazdu hydratacji)
// rhytm: animacja tylko przy zmianie wartości (jak licznik w skrypcie makiety CMToday) i tylko przy dozwolonym ruchu
// rhytm: sprężyna kończy w ok. sekundę (w makietach 650 ms); oryginalna dochodziła do pełnych groszy ponad 7 s
// rhytm: format pl-PL (przecinek) albo własny `format`, kolor dziedziczony (bez text-black)
import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react"
import { useMotionValue, useSpring } from "motion/react"

import { cn } from "@/lib/utils"

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number
  decimalPlaces?: number
  // Tekst dla wartości pośredniej i końcowej, np. 430 → „7:10”
  format?: (value: number) => string
}

const napis = (v: number, decimalPlaces: number, format?: (value: number) => string) =>
  format
    ? format(v)
    : new Intl.NumberFormat("pl-PL", {
        minimumFractionDigits: decimalPlaces,
        maximumFractionDigits: decimalPlaces,
      }).format(v)

export function NumberTicker({
  value,
  className,
  decimalPlaces = 0,
  format,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  // Tekst z pierwszego renderu zostaje w drzewie Reacta; kolejne wartości wpisujemy przez ref
  const [poczatek] = useState(() => napis(value, decimalPlaces, format))
  const motionValue = useMotionValue(value)
  const springValue = useSpring(motionValue, { damping: 35, stiffness: 300 })

  useEffect(() => {
    if (motionValue.get() === value) return
    const ograniczony = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
    if (ograniczony) {
      motionValue.jump(value)
      springValue.jump(value)
      if (ref.current) ref.current.textContent = napis(value, decimalPlaces, format)
    } else {
      motionValue.set(value)
    }
  }, [value, motionValue, springValue, decimalPlaces, format])

  useEffect(
    () =>
      springValue.on("change", (latest) => {
        if (ref.current) ref.current.textContent = napis(Number(latest.toFixed(decimalPlaces)), decimalPlaces, format)
      }),
    [springValue, decimalPlaces, format]
  )

  return (
    <span ref={ref} className={cn("inline-block tabular-nums", className)} {...props}>
      {poczatek}
    </span>
  )
}
