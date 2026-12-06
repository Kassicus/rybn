"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Settings, Trash2, X, Edit2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Heading, Text } from "@/components/ui/text";
import { ImageInput } from "@/components/ui/image-input";
import { WishlistPrivacySelector } from "@/components/wishlist/WishlistPrivacySelector";
import {
  fromStored,
  toStored,
  type PrivacyChoice,
} from "@/lib/wishlist/privacy-choice";
import { FormSection } from "@/components/profile/FormSection";
import { ItemDetailsField, detailError } from "@/components/wishlist/ItemDetailsField";
import { ItemOccasionPicker } from "@/components/wishlist/ItemOccasionPicker";
import { NoOccasionWarning } from "@/components/wishlist/NoOccasionWarning";
import { useItemOccasions } from "@/components/wishlist/useItemOccasions";
import { shownDetails, type ShownDetail } from "@/lib/wishlist/details";
import { useUser } from "@clerk/nextjs";
import { deleteWishlistItem, updateWishlistItem } from "@/lib/actions/wishlist";
import { wishlistItemSchema, type WishlistItemFormData, PRIORITY_INFO } from "@/lib/schemas/wishlist";
import type { GroupType } from "@/types/privacy";

interface WishlistItemSettingsProps {
  itemId: string;
  itemTitle: string;
  item: {
    title: string;
    description?: string | null;
    /** The details as stored (`{ kind, value }`, plus `label` for the person's own kind). */
    details?: unknown;
    url?: string | null;
    price?: number | null;
    /** Signed, renderable. Expires -- never store it back. */
    image_url?: string | null;
    /** The raw stored value (object path or external URL). This is what a save
     *  must write back; seeding the form from image_url would persist a URL
     *  that dies in an hour. */
    image_path?: string | null;
    priority: 'low' | 'medium' | 'high' | 'must-have';
    category?: string | null;
    privacy_settings: {
      visibleToGroupTypes: GroupType[];
      restrictToGroup?: string | null;
    };
  };
  /**
   * Called after a successful save, so the OWNER of this item can re-fetch it.
   *
   * router.refresh() is not enough on its own here: the only page that renders
   * this component fetches in a useEffect, which refresh() does not re-run. Left
   * unwired, `item` stays at its mount-time value while the form holds the newly
   * saved one -- so reopening the modal shows previewUrl = signed(OLD path)
   * beside a form holding the NEW path. The thumbnail is of the wrong image.
   *
   * The save itself was never at risk: useForm captures defaultValues once at
   * mount, so the form keeps the new path and a second save writes it again. An
   * earlier version of this comment claimed the old path would be written back
   * over the new one. It would not.
   */
  onSaved?: () => void;
}

/** "A", "A and B", "A, B, and C". */
const NAMES = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

export function WishlistItemSettings({
  itemId,
  itemTitle,
  item,
  onSaved,
}: WishlistItemSettingsProps) {
  const router = useRouter();
  const { user } = useUser();
  const [showModal, setShowModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [viewMode, setViewMode] = useState<'menu' | 'edit'>('menu');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<ShownDetail[]>(() => shownDetails(item.details));
  // Set when the person uses the details control, cleared when a save succeeds. A save carries `details` only while it
  // is set; otherwise the server leaves the stored details as they are, however old this dialog's copy is.
  const [detailsChanged, setDetailsChanged] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
    getValues,
  } = useForm<WishlistItemFormData>({
    // @ts-expect-error - Zod resolver type inference mismatch with React Hook Form
    resolver: zodResolver(wishlistItemSchema),
    defaultValues: {
      title: item.title,
      description: item.description || undefined,
      url: item.url || undefined,
      price: item.price || undefined,
      image_url: item.image_path || undefined,
      priority: item.priority,
      category: item.category || undefined,
      visible_to_group_types: item.privacy_settings?.visibleToGroupTypes || ['family', 'friends', 'work', 'custom'],
      restrict_to_group: item.privacy_settings?.restrictToGroup || null,
    },
  });

  const selectedPriority = watch("priority");
  // The form holds the stored two-axis shape; the selector speaks in three
  // plain choices. An item saved before the group-type toggles were removed
  // reads back as `legacyTypes`, which the selector shows as its own row so
  // editing the title cannot quietly widen who can see it.
  //
  // The choice is kept as the selector gave it, not read back from the form.
  // "Just one group" begins with no group picked, and the stored shape cannot
  // say that: an empty restriction reads back as no restriction, so the
  // choice would come back as "Only you".
  const [privacyChoice, setChoice] = useState<PrivacyChoice>(() =>
    fromStored({
      visibleToGroupTypes: getValues("visible_to_group_types") ?? [],
      restrictToGroup: getValues("restrict_to_group") ?? null,
    })
  );

  const setPrivacyChoice = (choice: PrivacyChoice) => {
    setChoice(choice);
    const stored = toStored(choice);
    setValue("visible_to_group_types", stored.visibleToGroupTypes, { shouldDirty: true });
    setValue("restrict_to_group", stored.restrictToGroup, { shouldDirty: true });
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);

    const result = await deleteWishlistItem(itemId);

    if (result.error) {
      setError(result.error);
      setIsDeleting(false);
    } else {
      router.push("/wishlist");
      router.refresh();
    }
  };

  // "For an occasion": what the item may be tagged for, as boxes to tick, the
  // item's own tags ticked. Read each time the editor is opened (editRound
  // counts the openings), since the tags can also be changed from the item's
  // card; written once the item itself is saved (useItemOccasions).
  const [editRound, setEditRound] = useState(0);
  const occasions = useItemOccasions({
    itemId,
    round: editRound,
    enabled: viewMode === 'edit',
  });
  const occasionBoxes = useRef<HTMLDivElement>(null);
  // The form as "Save Changes" found it, tagged for nothing: held while the
  // person is asked whether to pick an occasion first (NoOccasionWarning).
  const [heldForOccasion, setHeldForOccasion] = useState<WishlistItemFormData | null>(null);

  const openEditor = () => {
    setEditRound((round) => round + 1);
    setViewMode('edit');
  };

  const save = async (data: WishlistItemFormData) => {
    setIsSaving(true);
    setError(null);

    const result = await updateWishlistItem(
      itemId,
      detailsChanged ? { ...data, details } : data
    );

    if (result.error) {
      setError(result.error);
      setIsSaving(false);
      return;
    }

    // Show what was stored: a row the server dropped (one left empty) is not there when the dialog reopens.
    if ("data" in result && result.data) setDetails(shownDetails(result.data.details));
    setDetailsChanged(false);

    // The item is saved; now its tags, which are written separately.
    const missed = await occasions.write(itemId);

    // The dialog stays mounted, so the button must not stay in its saving state for the next save.
    setIsSaving(false);
    router.refresh();
    onSaved?.();

    if (missed.length > 0) {
      // Saved, but a tick was not written. The editor stays open and says
      // which, on a fresh reading of the item's tags: saving the old ticks
      // again would repeat the writes that did go through.
      setError(
        `Your changes were saved, except what the item is for: ${NAMES.format(missed)} could not be changed. The boxes show how it stands now.`
      );
      setEditRound((round) => round + 1);
      return;
    }

    setShowModal(false);
    setViewMode('menu');
  };

  // Reached only with a form that may be saved: a broken rule is said first.
  const onSubmit = async (data: WishlistItemFormData) => {
    if (occasions.lacksOccasion) {
      setHeldForOccasion(data);
      return;
    }
    await save(data);
  };

  const pickAnOccasion = () => {
    setHeldForOccasion(null);
    occasionBoxes.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
  };

  const saveAnyway = () => {
    const data = heldForOccasion;
    setHeldForOccasion(null);
    if (data) void save(data);
  };

  const handleClose = () => {
    setShowModal(false);
    setShowDeleteConfirm(false);
    setViewMode('menu');
    setError(null);
  };

  return (
    <>
      <Button variant="secondary" size="small" onClick={() => setShowModal(true)}>
        <Settings className="w-4 h-4" />
        Settings
      </Button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border border-light-border bg-light-background p-6 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <Heading level="h3">
                {viewMode === 'edit' ? 'Edit Item' : 'Item Settings'}
              </Heading>
              <button
                onClick={handleClose}
                className="p-1 hover:bg-light-background-hover rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && !detailError(error, details) && (
              <div className="mb-4 p-3 rounded bg-error-light border border-error">
                <Text variant="error" size="sm">
                  {error}
                </Text>
              </div>
            )}

            {viewMode === 'menu' && !showDeleteConfirm && (
              <div className="space-y-4">
                {/* Edit Section */}
                <div className="p-4 rounded-lg border border-light-border">
                  <Heading level="h4" className="mb-2">
                    Edit Item
                  </Heading>
                  <Text size="sm" variant="secondary" className="mb-3">
                    Update the details of this wishlist item
                  </Text>
                  <Button
                    variant="secondary"
                    onClick={openEditor}
                  >
                    <Edit2 className="w-4 h-4" />
                    Edit Item
                  </Button>
                </div>

                {/* Danger Zone */}
                <div className="p-4 rounded-lg border border-light-border">
                  <Heading level="h4" className="mb-2">
                    Danger Zone
                  </Heading>
                  <Text size="sm" variant="secondary" className="mb-3">
                    Deleting this item is permanent and cannot be undone.
                  </Text>
                  <Button
                    variant="destructive"
                    onClick={() => setShowDeleteConfirm(true)}
                    disabled={isDeleting}
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete Item
                  </Button>
                </div>
              </div>
            )}

            {viewMode === 'menu' && showDeleteConfirm && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg border-2 border-error bg-error-light">
                  <Heading level="h4" className="mb-2 text-error">
                    Are you absolutely sure?
                  </Heading>
                  <Text size="sm" variant="secondary" className="mb-2">
                    This will permanently delete <strong>{itemTitle}</strong>.
                  </Text>
                  <Text size="sm" variant="secondary">
                    This action cannot be undone.
                  </Text>
                </div>

                <div className="flex gap-3">
                  <Button
                    variant="secondary"
                    onClick={() => setShowDeleteConfirm(false)}
                    disabled={isDeleting}
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={handleDelete}
                    loading={isDeleting}
                    className="flex-1"
                  >
                    <Trash2 className="w-4 h-4" />
                    Yes, Delete Forever
                  </Button>
                </div>
              </div>
            )}

            {viewMode === 'edit' && (
              // @ts-expect-error - Form submit handler type inference
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                {/* Basic Information */}
                <FormSection title="The item" description="What would you like to receive?">
                  <div className="space-y-4">
                    <div>
                      <Label required>Title</Label>
                      <Input
                        {...register("title")}
                        type="text"
                        placeholder="e.g., Nintendo Switch, Blue Sweater, Coffee Maker"
                        error={errors.title?.message}
                        className="mt-1"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <ItemDetailsField
                        value={details}
                        onChange={(next) => {
                          setDetails(next);
                          setDetailsChanged(true);
                        }}
                        error={detailError(error, details)}
                      />
                    </div>

                    <div>
                      <Label>Description</Label>
                      <Textarea
                        {...register("description")}
                        placeholder="Anything else that helps someone get the right one."
                        error={errors.description?.message}
                        className="mt-1"
                        rows={3}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label>URL</Label>
                        <Input
                          {...register("url")}
                          type="url"
                          placeholder="https://example.com/product"
                          error={errors.url?.message}
                          className="mt-1"
                        />
                      </div>

                      <div>
                        <Label>Price</Label>
                        <Input
                          {...register("price", {
                            // Empty, missing or unparseable reads as no price, never NaN (a remounted input can hand back undefined).
                            setValueAs: (v) => {
                              const n = typeof v === "number" ? v : parseFloat(v);
                              return Number.isFinite(n) ? n : null;
                            },
                          })}
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          error={errors.price?.message}
                          className="mt-1"
                        />
                      </div>
                    </div>

                    <div>
                      <Label>Category</Label>
                      <Input
                        {...register("category")}
                        type="text"
                        placeholder="e.g., Electronics, Clothing, Books"
                        error={errors.category?.message}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label>Image</Label>
                      {user && (
                        <ImageInput
                          value={watch("image_url")}
                          previewUrl={item.image_url}
                          onChange={(url) => setValue("image_url", url || "")}
                          bucket="wishlist-images"
                          userId={user.id}
                          error={errors.image_url?.message}
                          className="mt-1"
                        />
                      )}
                    </div>
                  </div>
                </FormSection>

                {/* Priority */}
                <FormSection title="Priority" description="How much do you want this?">
                  <div className="grid grid-cols-2 gap-3">
                    {(Object.keys(PRIORITY_INFO) as Array<keyof typeof PRIORITY_INFO>).map((priority) => {
                      const info = PRIORITY_INFO[priority];
                      const isSelected = selectedPriority === priority;

                      return (
                        <button
                          key={priority}
                          type="button"
                          onClick={() => setValue("priority", priority)}
                          className={`p-4 rounded-lg border-2 transition-all text-left ${
                            isSelected
                              ? "border-primary bg-primary-50"
                              : "border-light-border hover:border-primary-200"
                          }`}
                        >
                          <Text size="sm" className={`font-medium ${isSelected ? "text-primary" : ""}`}>
                            {info.label}
                          </Text>
                          <Text variant="secondary" size="sm" className="mt-1">
                            {info.description}
                          </Text>
                        </button>
                      );
                    })}
                  </div>
                </FormSection>

                {/* Privacy Settings */}
                <WishlistPrivacySelector
                  choice={privacyChoice}
                  onChange={setPrivacyChoice}
                  groupRequired={Boolean(errors.restrict_to_group)}
                />

                {/* Occasions */}
                <FormSection
                  title="For an occasion"
                  description="The holiday or occasion you would like this for. Tick as many as fit."
                >
                  <div ref={occasionBoxes}>
                    <ItemOccasionPicker
                      choices={occasions.choices}
                      failed={occasions.failed}
                      tickedKeys={occasions.tickedKeys}
                      onChange={occasions.setTickedKeys}
                    />
                  </div>
                </FormSection>

                {/* Form actions */}
                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setViewMode('menu')}
                    disabled={isSaving}
                  >
                    Back
                  </Button>
                  <Button type="submit" variant="primary" loading={isSaving}>
                    Save Changes
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {heldForOccasion && (
        <NoOccasionWarning
          saveAnyway="Save anyway"
          onChoose={pickAnOccasion}
          onSaveAnyway={saveAnyway}
        />
      )}
    </>
  );
}
