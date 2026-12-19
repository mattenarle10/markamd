import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, FilePlus2, FileText, FolderOpen, Sparkles, X } from "lucide-react";
import { Button, Icon, Overlay, Shortcut } from "@/components/primitives";
import { useI18n } from "@/lib";
import logoUrl from "@/assets/mascot/mdview-transpa-bg.png";
import notebookUrl from "@/assets/mascot/notebook.png";
import penUrl from "@/assets/mascot/pen.png";
import inspectUrl from "@/assets/mascot/inspect.png";
import exciteUrl from "@/assets/mascot/excite.png";

type WelcomeOverlayProps = {
  view: "start" | "tutorial";
  onClose: () => void;
  onNewFile: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
};

const SLIDES = [
  { id: "workspace", mascot: notebookUrl, keys: "⌘+⇧+O", action: "app.openFolder" },
  { id: "write", mascot: penUrl, keys: "⌘+T", action: "help.newTab" },
  { id: "context", mascot: inspectUrl },
  { id: "share", mascot: inspectUrl, keys: "⌘+⇧+C", action: "app.copyMarkdown" },
  { id: "palette", mascot: exciteUrl, keys: "⌘+K", action: "help.openPalette" },
];

export function WelcomeOverlay({ view, onClose, onNewFile, onOpenFile, onOpenFolder }: WelcomeOverlayProps) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  // Step zero is the launcher. Replaying the tour skips it.
  const [step, setStep] = useState(view === "start" ? 0 : 1);
  const slide = SLIDES[step - 1];
  const isLast = step === SLIDES.length;
  const next = () => setStep(s => Math.min(SLIDES.length, s + 1));
  const prev = () => setStep(s => Math.max(0, s - 1));

  useEffect(() => {
    panel.current?.focus();
    panel.current?.scrollTo(0, 0);
  }, [step]);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      const buttons = event.currentTarget.querySelectorAll("button");
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && (event.target === first || event.target === event.currentTarget)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      prev();
    } else if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      if (event.repeat) return;
      if (!slide) onNewFile();
      else if (isLast) onOpenFolder();
      else next();
    }
  };

  return (
    <Overlay open onClose={onClose} ariaLabel={slide ? t("command.tutorial") : "marka.md"} variant="modal">
      <div
        ref={panel}
        tabIndex={-1}
        onKeyDown={onKey}
        aria-labelledby="welcome-title"
        className={slide ? "mdv-welcome" : "mdv-welcome mdv-welcome--start"}
      >
        <div className="mdv-welcome__slide" key={step}>
          <img
            src={slide?.mascot ?? logoUrl}
            alt=""
            width={140}
            height={140}
            draggable={false}
            className="mdv-welcome__art"
          />
          <h1 className="mdv-welcome__title" id="welcome-title" aria-live="polite">
            {slide ? t(`welcome.${slide.id}`) : "marka.md"}
          </h1>
          {slide ? (
            <>
              <p className="mdv-welcome__body">{t(`welcome.${slide.id}Body`)}</p>
              {slide.keys && (
                <span className="mdv-welcome__chip">
                  <Shortcut keys={slide.keys} /> {t(slide.action)}
                </span>
              )}
            </>
          ) : (
            <div className="mdv-welcome__start">
              {[
                { icon: FilePlus2, label: t("app.newFile"), keys: "⌘+N", run: onNewFile },
                { icon: FileText, label: t("app.openFile"), keys: "⌘+O", run: onOpenFile },
                { icon: FolderOpen, label: t("app.openFolder"), keys: "⌘+⇧+O", run: onOpenFolder },
              ].map(({ icon, label, keys, run }) => (
                <Button key={keys} onClick={run} icon={<Icon icon={icon} size={17} />}>
                  {label}
                  <span className="mdv-welcome__keys"><Shortcut keys={keys} /></span>
                </Button>
              ))}
              <Button className="mdv-welcome__tour" onClick={next} icon={<Icon icon={Sparkles} size={17} />}>
                {t("command.tutorial")}
                <Icon icon={ChevronRight} size={16} />
              </Button>
            </div>
          )}
        </div>

        {slide && (
          <>
            <div className="mdv-welcome__dots">
              {SLIDES.map(({ id }, i) => (
                <button
                  key={id}
                  type="button"
                  className={`mdv-welcome__dot${i + 1 === step ? " is-active" : ""}`}
                  onClick={() => setStep(i + 1)}
                  aria-current={i + 1 === step ? "step" : undefined}
                  aria-label={t(`welcome.${id}`)}
                />
              ))}
            </div>
            <div className="mdv-welcome__actions">
              <Button onClick={prev} icon={<Icon icon={ChevronLeft} size={14} />}>{t("welcome.back")}</Button>
              {isLast ? (
                <Button variant="solid" onClick={onOpenFolder} icon={<Icon icon={FolderOpen} size={14} />}>
                  {t("app.openFolder")}
                </Button>
              ) : (
                <Button variant="solid" onClick={next} iconRight={<Icon icon={ChevronRight} size={14} />}>
                  {t("welcome.next")}
                </Button>
              )}
            </div>
          </>
        )}
        <Button className="mdv-welcome__close" aria-label={t("app.closeEsc")} onClick={onClose}>
          <Icon icon={X} size={16} />
        </Button>
      </div>
    </Overlay>
  );
}
