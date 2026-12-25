/**
 * Loaded into every process of the test bb: its clock starts at one fixed
 * moment and then runs as usual, so ages, dates and reset times are the same
 * in every run. A copy started later goes on from the time in CL_CLOCK.
 */
const start = Number(process.env.CL_CLOCK);
if (start) {
  const RealDate = Date;
  const shift = start - Number(process.env.CL_CLOCK_REAL);
  const now = () => RealDate.now() + shift;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(now());
      else super(...args);
    }
    static now() {
      return now();
    }
  };
}
