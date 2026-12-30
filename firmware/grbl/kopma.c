/*
  kopma.c - stops the machine when the host goes silent (PCB CNC Stüdyosu addition)
  Part of a modified Grbl. Grbl is free software under the GNU GPL v3 or later, see COPYING.

  Stock Grbl has no host time-out: if the browser freezes or the computer sleeps, it finishes the
  buffered motions and the spindle keeps turning. With this addition, when the machine is moving or
  the spindle is on and no byte arrives for KOPMA_SURE_MS, Grbl's own safety-door routine is raised:
  controlled deceleration, spindle off, position kept. Nothing restarts by itself.
  The host must therefore send something regularly, e.g. the '?' status query.
*/
#include "grbl.h"

#ifdef KOPMA_BEKCISI
volatile uint8_t kopma_sayac;

void kopma_init()
{
  kopma_sayac = 0;
  uint8_t sreg = SREG;
  cli();
  wdt_reset();
  MCUSR &= ~(1<<WDRF);
  WDTCSR = (1<<WDCE) | (1<<WDE);
  WDTCSR = (1<<WDIE) | (1<<WDP1) | (1<<WDP0); // Interrupt only, 16K cycles, about 125 ms
  SREG = sreg;
}

ISR(WDT_vect)
{
  if (kopma_sayac < KOPMA_ESIK) { kopma_sayac++; return; }
  // Raised once per moving state: SAFETY_DOOR itself is not in the list.
  if ((sys.state & (STATE_CYCLE | STATE_HOLD | STATE_HOMING | STATE_JOG)) ||
      ((sys.state == STATE_IDLE) && (spindle_get_state() != SPINDLE_STATE_DISABLE))) {
    system_set_exec_state_flag(EXEC_SAFETY_DOOR);
  }
}
#endif
