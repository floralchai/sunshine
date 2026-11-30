import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"

const BackToTop: QuartzComponent = ({ displayClass }: QuartzComponentProps) => {
  return (
    <div class={["back-to-top", displayClass].filter(Boolean).join(" ")}>
      <button
        type="button"
        data-back-to-top
        aria-label="Scroll to top"
      >
        ↑ Back to top
      </button>
    </div>
  )
}

BackToTop.afterDOMLoaded = `
  const backToTopState = window.__tawnyFlorBackToTop ?? (window.__tawnyFlorBackToTop = {
    initialized: false,
    scheduled: false,
  });

  const updateBackToTopVisibility = () => {
    const control = document.querySelector(".back-to-top");
    if (!control) return;

    const shouldShow =
      window.scrollY > 100 ||
      document.documentElement.scrollTop > 100 ||
      document.body.scrollTop > 100;

    const nextDisplay = shouldShow ? "flex" : "none";
    if (control.style.display !== nextDisplay) {
      control.style.display = nextDisplay;
    }
  };

  if (!backToTopState.initialized) {
    window.addEventListener("scroll", () => {
      if (backToTopState.scheduled) return;

      backToTopState.scheduled = true;
      window.requestAnimationFrame(() => {
        backToTopState.scheduled = false;
        updateBackToTopVisibility();
      });
    }, { passive: true });

    document.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("[data-back-to-top]");
      if (!button) return;

      event.preventDefault();
      const prefersReducedMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

      window.scrollTo({
        top: 0,
        left: 0,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    });

    backToTopState.initialized = true;
  }

  // Re-check after every Quartz SPA navigation in case the footer was replaced.
  updateBackToTopVisibility();
`

export default (() => BackToTop) satisfies QuartzComponentConstructor
