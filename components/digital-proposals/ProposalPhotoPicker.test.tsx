// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProposalPhotoPicker, type ProposalPhotoPickerProps } from "./ProposalPhotoPicker";

const photos = ["https://example.com/front.jpg", "https://example.com/living.jpg", "https://example.com/bed.jpg"];
const value = { heroImageUrl: photos[0], gallery: photos.slice(0, 2) };
function renderPicker(overrides: Partial<ProposalPhotoPickerProps> = {}) {
  const props = { open: true, onOpenChange: vi.fn(), availablePhotos: photos, value, onSave: vi.fn().mockResolvedValue(true), ...overrides };
  return { ...render(<ProposalPhotoPicker {...props} />), props };
}
const checkbox = (index: number) => screen.getByRole("checkbox", { name: `Select photo ${index}` }) as HTMLInputElement;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("defers watermark requests for historical campaigns until they are opened", async () => {
  const older = "https://example.com/previous-sale.jpg";
  renderPicker({ availablePhotos: [...photos, older], photoHistory: { [older]: { older: true } },
    onUpload: vi.fn() });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(JSON.stringify(vi.mocked(fetch).mock.calls)).not.toContain("previous-sale");
  fireEvent.click(button("Show older photos (1)"));
  await waitFor(() => expect(JSON.stringify(vi.mocked(fetch).mock.calls)).toContain("previous-sale"));
});

it("uses the first upload as the cover when no images exist and keeps failed uploads retryable", async () => {
  const onUpload = vi.fn().mockResolvedValueOnce({ urls: [], error: "Try a smaller photo." }).mockResolvedValueOnce({ urls: photos });
  const { props } = renderPicker({ availablePhotos: [], value: { heroImageUrl: "", gallery: [] }, onUpload });
  const input = screen.getByLabelText("Choose photos to upload");
  const add = () => fireEvent.change(input, { target: { files: [new File(["image"], "new.jpg")] } });
  add();
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Try a smaller photo.");
  add();
  await screen.findByRole("button", { name: "Photo 1 is the cover photo" });
  expect(props.onSave).not.toHaveBeenCalled();
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({ heroImageUrl: photos[0], gallery: photos }));
});

it("keeps the existing cover first during uploads and separates older library images", async () => {
  const uploaded = "https://example.com/new.jpg";
  const { props } = renderPicker({ coverFirst: true, photoHistory: { [photos[2]]: { date: "2021-01-01", older: true } },
    onUpload: async () => ({ urls: [uploaded] }) });
  expect(screen.queryByRole("button", { name: "Make photo 3 the cover" })).toBeNull();
  fireEvent.click(button("Show older photos (1)"));
  expect(button("Make photo 3 the cover")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Choose photos to upload"), { target: { files: [new File(["image"], "new.jpg")] } });
  await waitFor(() => expect(screen.getByAltText("Property photo 2").getAttribute("src")).toBe(uploaded));
  expect(button("Photo 1 is the cover photo")).toBeTruthy();
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({ heroImageUrl: photos[0], gallery: [...value.gallery, uploaded] }));
});

it("pins a saved upload and a newly chosen historical cover without reordering the saved gallery or frames", async () => {
  const uploaded = "https://example.com/new.jpg";
  const gallery = [photos[1], photos[0], uploaded];
  const frames = [{ imageUrl: uploaded, edge: "top" as const, trim: 10, focus: 45 }];
  const { props } = renderPicker({ coverFirst: true, availablePhotos: [...photos, uploaded],
    photoHistory: { [photos[2]]: { older: true, date: "2020-03-05" } },
    value: { gallery, frames, heroImageUrl: uploaded } });
  expect(screen.getByAltText("Property photo 1").getAttribute("src")).toBe(uploaded);
  expect(checkbox(1).disabled).toBe(true);
  expect(screen.getAllByRole("article")).toHaveLength(3);
  fireEvent.click(button("Show older photos (1)"));
  fireEvent.click(button("Make photo 4 the cover"));
  expect(screen.getByAltText("Property photo 1").getAttribute("src")).toBe(photos[2]);
  expect(screen.getAllByRole("article")).toHaveLength(4);
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({ heroImageUrl: photos[2], gallery: [...gallery, photos[2]], frames }));
});

it("keeps the cover included and saves local choices only after explicit Save", async () => {
  const { props } = renderPicker();
  expect(screen.getByRole("dialog", { name: "Proposal photos" })).toBeTruthy();
  expect(screen.getByText(/Other photos appear only in template photo sections or supported PDF layouts/)).toBeTruthy();
  expect(checkbox(1).checked).toBe(true);
  expect(checkbox(1).disabled).toBe(true);
  fireEvent.click(button("Make photo 3 the cover"));
  expect(checkbox(3).checked).toBe(true);
  expect(checkbox(3).disabled).toBe(true);
  expect(checkbox(1).disabled).toBe(false);
  fireEvent.click(checkbox(1));
  expect(screen.getByRole("status").textContent).toBe("2 of 25 photos selected");
  expect(props.onSave).not.toHaveBeenCalled();
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
  expect(props.onSave).toHaveBeenCalledExactlyOnceWith({ heroImageUrl: photos[2], gallery: [photos[1], photos[2]] });
});

it("blocks dismissal and duplicate submissions during saving, preserving choices after failure", async () => {
  let finish!: (saved: boolean) => void;
  const onSave = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
  const { props } = renderPicker({ onSave });
  fireEvent.click(button("Make photo 3 the cover"));
  const save = button("Save photos");
  fireEvent.click(save);
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(button("Saving photos…").disabled).toBe(true);
  expect(button("Cancel").disabled).toBe(true);
  expect(button("Cancel photo changes").disabled).toBe(true);
  expect(checkbox(2).disabled).toBe(true);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
  expect(props.onOpenChange).not.toHaveBeenCalled();
  await act(async () => finish(false));
  expect(screen.getByRole("alert").textContent).toContain("Your choices are kept");
  expect(button("Photo 3 is the cover photo")).toBeTruthy();
  expect(checkbox(3).checked).toBe(true);
  expect(button("Cancel").disabled).toBe(false);
  fireEvent.click(button("Cancel"));
  expect(props.onOpenChange).toHaveBeenCalledWith(false);
});

it("shows the detailed parent error without a duplicate generic alert", async () => {
  const onSave = vi.fn().mockResolvedValue(false);
  const { rerender, props } = renderPicker({ onSave });
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  rerender(<ProposalPhotoPicker {...props} error="This proposal was changed elsewhere. Reload before saving." />);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toBe("This proposal was changed elsewhere. Reload before saving.");
  expect(button("Save photos").disabled).toBe(false);
});

it("allows retry after an unexpected save rejection", async () => {
  const onSave = vi.fn().mockRejectedValueOnce(new Error("Connection lost. Try again.")).mockResolvedValueOnce(true);
  const { props } = renderPicker({ onSave });
  fireEvent.click(checkbox(2));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Connection lost. Try again."));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
  expect(onSave).toHaveBeenLastCalledWith({ heroImageUrl: photos[0], gallery: [photos[0]] });
});

it("protects dirty choices on browser navigation and resets them on a fresh opening", async () => {
  const { unmount, props } = renderPicker();
  const pristine = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(pristine);
  expect(pristine.defaultPrevented).toBe(false);
  fireEvent.click(checkbox(2));
  const dirty = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
  fireEvent.click(button("Cancel"));
  expect(props.onSave).not.toHaveBeenCalled();
  unmount();
  renderPicker();
  expect(checkbox(2).checked).toBe(true);
  const reopened = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(reopened);
  expect(reopened.defaultPrevented).toBe(false);
});

it("removes the unsaved navigation guard when photos save successfully", async () => {
  renderPicker();
  fireEvent.click(checkbox(2));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(button("Save photos").disabled).toBe(false));
  const saved = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(saved);
  expect(saved.defaultPrevented).toBe(false);
});

it("caps existing photo selections at 25 while preserving the cover and explains how to replace a photo", async () => {
  const availablePhotos = Array.from({ length: 27 }, (_, index) => `https://example.com/${index}.jpg`);
  const onSave = vi.fn<ProposalPhotoPickerProps["onSave"]>().mockResolvedValue(true);
  renderPicker({ onSave, availablePhotos, value: { heroImageUrl: availablePhotos[26], gallery: availablePhotos } });
  expect(screen.getByRole("status").textContent).toBe("25 of 25 photos selected");
  expect(checkbox(27).checked).toBe(true);
  expect(checkbox(27).disabled).toBe(true);
  expect(checkbox(25).checked).toBe(false);
  expect(button("Make photo 25 the cover").disabled).toBe(true);
  expect(checkbox(25).disabled).toBe(true);
  expect(screen.getByText(/25-photo limit reached/)).toBeTruthy();
  fireEvent.click(checkbox(1));
  expect(button("Make photo 25 the cover").disabled).toBe(false);
  fireEvent.click(button("Make photo 25 the cover"));
  expect(screen.getByRole("status").textContent).toBe("25 of 25 photos selected");
  expect(checkbox(25).checked).toBe(true);
  expect(checkbox(25).disabled).toBe(true);
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  const saved = onSave.mock.calls[0][0];
  expect(saved.heroImageUrl).toBe(availablePhotos[24]);
  expect(saved.gallery).toHaveLength(25);
  expect(new Set(saved.gallery).size).toBe(25);
});

it("deduplicates photos and adds an omitted cover to the selected photos", () => {
  renderPicker({ availablePhotos: [photos[0], photos[0], photos[1]], value: { heroImageUrl: photos[2], gallery: [photos[1], photos[1]] } });
  expect(screen.getAllByRole("article")).toHaveLength(3);
  expect(checkbox(3).checked).toBe(true);
  expect(checkbox(3).disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("2 of 25 photos selected");
});

it("provides an empty state when there are no photos and keeps Cancel available", () => {
  renderPicker({ availablePhotos: [], value: { heroImageUrl: "", gallery: [] }, disabled: true });
  expect(screen.getByText("No property photos available")).toBeTruthy();
  expect(button("Save photos").disabled).toBe(true);
  expect(button("Cancel").disabled).toBe(false);
});

it("labels unavailable thumbnails while keeping their saved selection intact", () => {
  renderPicker();
  fireEvent.error(screen.getByAltText("Property photo 1"));
  expect(screen.getByText("Photo unavailable")).toBeTruthy();
  expect(checkbox(1).checked).toBe(true);
});

it("explains when an omitted cover page will keep photos out of the proposal", () => {
  renderPicker({ coverPageIncluded: false });
  expect(screen.getByText("Turn on the cover page in Edit pages to show your cover photo.")).toBeTruthy();
  expect(button("Save photos").disabled).toBe(false);
});

const review = {
  scanning: false, unchecked: 0,
  marks: new Map(photos.map(photo => [photo, { corner: "bottom right" as const, trim: 19 }])),
};
const permission = () => screen.getByRole("checkbox", { name: /I have permission/ });

it("previews reversible frames and batches only selected matches with permission and explicit save", async () => {
  const { props } = renderPicker({ review });
  fireEvent.click(button("Review frames"));
  fireEvent.click(button("Phone"));
  fireEvent.change(screen.getByRole("slider", { name: "Horizontal focus" }), { target: { value: "65" } });
  expect(screen.getByAltText("Framed photo 1").style.objectPosition).toBe("65% 40.5%");
  expect(button("Use frame").disabled).toBe(true);
  fireEvent.click(permission());
  fireEvent.click(screen.getByRole("checkbox", { name: /suggested frames/ }));
  expect(button("Use 2 frames").disabled).toBe(true);
  fireEvent.click(permission());
  fireEvent.click(button("Use 2 frames"));
  expect(props.onSave).not.toHaveBeenCalled();
  expect(screen.getByAltText("Property photo 1").style.objectPosition).toBe("65% 40.5%");
  expect(screen.getByAltText("Property photo 3").style.objectPosition).toBe("");
  fireEvent.click(button("Make photo 2 the cover"));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({
    heroImageUrl: photos[1], gallery: value.gallery, frames: [
      { imageUrl: photos[0], edge: "bottom", trim: 19, focus: 65 },
      { imageUrl: photos[1], edge: "bottom", trim: 19, focus: 50 },
    ],
  }));
});

it("supports manual framing when no mark is detected and drops it on deselection", async () => {
  const { props } = renderPicker();
  fireEvent.click(button("Frame photo 2"));
  fireEvent.change(screen.getByRole("combobox", { name: "Trim from" }), { target: { value: "top" } });
  fireEvent.change(screen.getByRole("slider", { name: "Minimum trim" }), { target: { value: "15" } });
  fireEvent.click(permission());
  fireEvent.click(button("Use frame"));
  expect(screen.getByAltText("Property photo 2").style.translate).toBe("0 -15%");
  fireEvent.click(checkbox(2));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({ heroImageUrl: photos[0], gallery: [photos[0]] }));
});

it("allows cancelling a change to a saved frame or restoring the original", async () => {
  const framed = { ...value, frames: [{ imageUrl: photos[0], edge: "bottom" as const, trim: 15, focus: 70 }] };
  const { props } = renderPicker({ value: framed, review });
  fireEvent.click(button("Frame photo 1"));
  fireEvent.click(button("Reset"));
  fireEvent.click(button("Back to photos"));
  await waitFor(() => expect(screen.getByAltText("Property photo 1").style.objectPosition).toBe("70% 42.5%"));
  fireEvent.click(button("Frame photo 1"));
  fireEvent.click(button("Remove frame"));
  fireEvent.click(button("Save photos"));
  await waitFor(() => expect(props.onSave).toHaveBeenCalledWith(value));
});

it("keeps a preview available without making it the cover or selecting it", () => {
  renderPicker({ availablePhotos: photos.slice(0, 2), value: { heroImageUrl: "", gallery: [] } });
  expect(screen.getByRole("status").textContent).toBe("0 of 25 photos selected");
  expect(button("Save photos").disabled).toBe(true);
  fireEvent.click(button("Make photo 1 the cover"));
  expect(checkbox(1).checked).toBe(true);
  expect(button("Save photos").disabled).toBe(false);
});
