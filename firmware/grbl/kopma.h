/*
  kopma.h - stops the machine when the host goes silent (PCB CNC Stüdyosu addition)
  Part of a modified Grbl. Grbl is free software under the GNU GPL v3 or later, see COPYING.
*/
#ifndef kopma_h
#define kopma_h

#ifdef KOPMA_BEKCISI
  // One watchdog-timer tick is about 125 ms (128 kHz oscillator, +-10%).
  #define KOPMA_TICK_MS 125
  #define KOPMA_ESIK (KOPMA_SURE_MS/KOPMA_TICK_MS)

  // Ticks since the last byte from the host. Cleared by the serial receive interrupt.
  extern volatile uint8_t kopma_sayac;

  // Starts the watchdog timer in interrupt-only mode. It never resets the chip.
  void kopma_init();
#endif
#endif
