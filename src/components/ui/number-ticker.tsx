"use client"

// rhytm: the server and the first render show the final value (no jump from 0, no hydration mismatch) and only a later
// change animates, if motion is allowed. The spring ends in about a second; the original took over 7 s to settle on the
// last digits. The format is pl-PL or a custom `format`, and the color is inherited.
import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react"
import { useMotionValue, useSpring } from "motion/react"

import { cn } from "@/lib/utils"

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
  value: number
  decimalPlaces?: number
  // Text for intermediate and final values, for example 430 → "7:10"
  format?: (value: number) => string
}

const formatValue = (v: number, decimalPlaces: number, format?: (value: number) => string) =>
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
  // The text of the first render stays in the React tree; later values are written through the ref
  const [initialText] = useState(() => formatValue(value, decimalPlaces, format))
  const motionValue = useMotionValue(value)
  const springValue = useSpring(motionValue, { damping: 35, stiffness: 300 })

  useEffect(() => {
    if (motionValue.get() === value) return
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
    if (reducedMotion) {
      motionValue.jump(value)
      springValue.jump(value)
      if (ref.current) ref.current.textContent = formatValue(value, decimalPlaces, format)
    } else {
      motionValue.set(value)
    }
  }, [value, motionValue, springValue, decimalPlaces, format])

  useEffect(
    () =>
      springValue.on("change", (latest) => {
        if (ref.current) ref.current.textContent = formatValue(Number(latest.toFixed(decimalPlaces)), decimalPlaces, format)
      }),
    [springValue, decimalPlaces, format]
  )

  return (
    <span ref={ref} className={cn("inline-block tabular-nums", className)} {...props}>
      {initialText}
    </span>
  )
}
