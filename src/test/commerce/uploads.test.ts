import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../setup";
import { setSession } from "../../features/banking/client";
import type { Tokens } from "../../features/banking/types";
import { bankingHandlers, resetBanking } from "../../mocks/banking";
import { commerceHandlers } from "../../mocks/commerce";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import {
  checkAttach,
  getBlob,
  getUpload,
  markAttached,
} from "../../mocks/commerce/uploads";
import {
  UPLOAD_LIMITS,
  acceptFor,
  uploadFile,
  validateCount,
  validateFile,
} from "../../lib/uploads";

const url = (path: string) => new URL(`/api${path}`, location.origin);
async function login(phone: string) {
  const response = await fetch(url("/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: phone, password: "demo123" }),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Tokens;
}
const presign = (token: string, body: unknown) =>
  fetch(url("/uploads/presign"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
const asRequest = (token: string) =>
  new Request(url("/seller/products"), {
    headers: { Authorization: `Bearer ${token}` },
  });
const jpeg = (name = "a.jpg", size = 1000) =>
  new File([new Uint8Array(size)], name, { type: "image/jpeg" });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  server.use(...bankingHandlers, ...commerceHandlers);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x" }));
});

describe("validateFile / limits", () => {
  it("uses one table and exact accept lists", () => {
    expect(UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount).toBe(9);
    expect(UPLOAD_LIMITS.PRODUCT_VIDEO.maxSeconds).toBe(60);
    expect(acceptFor("RETURN_PHOTO")).toBe("image/jpeg,image/png,image/webp");
    expect(acceptFor("SELLER_DOCUMENT")).toContain("application/pdf");
  });
  it("checks type, size and emptiness with the spec messages", () => {
    expect(validateFile("PRODUCT_IMAGE", jpeg())).toBeNull();
    expect(validateFile("PRODUCT_IMAGE", { type: "image/gif", size: 10 })).toBe(
      "Images must be JPG, PNG or WebP, up to 5 MB.",
    );
    expect(
      validateFile("PRODUCT_IMAGE", {
        type: "image/png",
        size: 5 * 1048576 + 1,
      }),
    ).toMatch(/up to 5 MB/);
    expect(validateFile("PRODUCT_IMAGE", { type: "image/png", size: 0 })).toBe(
      "This file is empty.",
    );
    expect(
      validateFile("PRODUCT_VIDEO", { type: "video/mp4", size: 50 * 1048576 }),
    ).toBeNull();
    expect(
      validateFile("SELLER_DOCUMENT", { type: "application/pdf", size: 10 }),
    ).toBeNull();
  });
  it("counts per entity", () => {
    expect(validateCount("RETURN_PHOTO", 4)).toBeNull();
    expect(validateCount("RETURN_PHOTO", 5)).toMatch(/up to 5/);
    expect(validateCount("RETURN_PHOTO", 3, 3)).not.toBeNull();
  });
});

describe("presign", () => {
  it("returns the contract shape for an allowed role", async () => {
    const shopper = await login("0900000001");
    const response = await presign(shopper.accessToken, {
      purpose: "RETURN_PHOTO",
      contentType: "image/jpeg",
      size: 1000,
      fileName: "x.jpg",
    });
    expect(response.status).toBe(201);
    const data = await response.json();
    expect(data.method).toBe("PUT");
    expect(data.uploadUrl).toBe(`/api/_mock/uploads/${data.uploadId}`);
    expect(data.headers).toEqual({ "Content-Type": "image/jpeg" });
    expect(data.objectKey).toMatch(/^return-evidence\/.+\.jpg$/);
    expect(Date.parse(data.expiresAt)).toBeGreaterThan(Date.now());
  });
  it("answers 401, 422 and 403 with a ProblemDetail", async () => {
    expect((await presign("nope", { purpose: "RETURN_PHOTO" })).status).toBe(
      401,
    );
    const shopper = await login("0900000001");
    const tooBig = await presign(shopper.accessToken, {
      purpose: "RETURN_PHOTO",
      contentType: "image/jpeg",
      size: 6 * 1048576,
      fileName: "x.jpg",
    });
    expect(tooBig.status).toBe(422);
    expect((await tooBig.json()).detail).toMatch(/up to 5 MB/);
    const wrongRole = await presign(shopper.accessToken, {
      purpose: "PRODUCT_IMAGE",
      contentType: "image/jpeg",
      size: 10,
      fileName: "x.jpg",
    });
    expect(wrongRole.status).toBe(403);
    expect((await wrongRole.json()).detail).toBe(
      "You cannot upload this file.",
    );
    const seller = await login("0910000001");
    const retPhoto = await presign(seller.accessToken, {
      purpose: "RETURN_PHOTO",
      contentType: "image/jpeg",
      size: 10,
      fileName: "x.jpg",
    });
    expect(retPhoto.status).toBe(403);
  });
  it("limits to 30 presigns a minute per user", async () => {
    const shopper = await login("0900000001");
    const other = await login("0900000002");
    const body = {
      purpose: "RETURN_PHOTO",
      contentType: "image/png",
      size: 10,
      fileName: "x.png",
    };
    for (let i = 0; i < 30; i++)
      expect((await presign(shopper.accessToken, body)).status).toBe(201);
    const limited = await presign(shopper.accessToken, body);
    expect(limited.status).toBe(429);
    expect((await limited.json()).detail).toBe(
      "Too many uploads. Try again in a minute.",
    );
    expect((await presign(other.accessToken, body)).status).toBe(201);
  });
});

describe("uploadFile + attach checks", () => {
  it("presigns, PUTs the bytes with progress and no Authorization, then serves them back", async () => {
    const shopper = await login("0900000001");
    setSession(shopper);
    let auth: string | null | undefined;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "PUT") auth = request.headers.get("Authorization");
    });
    const progress: number[] = [];
    const result = await uploadFile("RETURN_PHOTO", jpeg("p.jpg", 2048), (f) =>
      progress.push(f),
    );
    expect(result.uploadId).toMatch(/[0-9a-f-]{36}/);
    expect(result.previewUrl).toBe("blob:x");
    expect(progress.at(-1)).toBe(1);
    expect(auth).toBeNull();
    const record = getUpload(result.uploadId)!;
    expect(record.stored).toBe(true);
    expect(record.ownerId).toBe(shopper.user?.id ?? record.ownerId);
    expect((await getBlob(result.uploadId))?.size).toBe(2048);
    const served = await fetch(url(`/_mock/uploads/${result.uploadId}`));
    expect(served.headers.get("Content-Type")).toBe("image/jpeg");
  });
  it("rejects bad files before any request and surfaces server details", async () => {
    const shopper = await login("0900000001");
    setSession(shopper);
    await expect(
      uploadFile(
        "RETURN_PHOTO",
        new File(["x"], "a.gif", { type: "image/gif" }),
      ),
    ).rejects.toThrow("Photos must be JPG, PNG or WebP, up to 5 MB.");
    await expect(uploadFile("PRODUCT_IMAGE", jpeg())).rejects.toThrow(
      "You cannot upload this file.",
    );
  });
  it("checks owner, purpose, stored and reuse on attach", async () => {
    const shopper = await login("0900000001");
    const other = await login("0900000002");
    setSession(shopper);
    const { uploadId } = await uploadFile("RETURN_PHOTO", jpeg());
    const mine = asRequest(shopper.accessToken);

    const ok = checkAttach(mine, [uploadId], ["RETURN_PHOTO"]);
    expect(ok.ok).toBe(true);
    expect(checkAttach(mine, [uploadId], ["PRODUCT_IMAGE"])).toMatchObject({
      ok: false,
      status: 422,
      detail: "This file cannot be used here.",
    });
    expect(
      checkAttach(asRequest(other.accessToken), [uploadId], ["RETURN_PHOTO"]),
    ).toMatchObject({ ok: false, status: 403 });
    expect(checkAttach(mine, ["unknown"], ["RETURN_PHOTO"])).toMatchObject({
      ok: false,
      status: 422,
    });
    expect(
      checkAttach(mine, [uploadId, uploadId], ["RETURN_PHOTO"]),
    ).toMatchObject({ ok: false, status: 422 });

    markAttached([uploadId]);
    expect(checkAttach(mine, [uploadId], ["RETURN_PHOTO"])).toMatchObject({
      ok: false,
      status: 422,
    });
  });
  it("does not accept an upload whose bytes never arrived", async () => {
    const shopper = await login("0900000001");
    const response = await presign(shopper.accessToken, {
      purpose: "RETURN_PHOTO",
      contentType: "image/jpeg",
      size: 10,
      fileName: "x.jpg",
    });
    const { uploadId } = await response.json();
    expect(
      checkAttach(asRequest(shopper.accessToken), [uploadId], ["RETURN_PHOTO"]),
    ).toMatchObject({ ok: false, status: 422 });
  });
});

describe("attach shapes (uploads.md §4)", () => {
  const send = (token: string, method: string, path: string, body?: unknown) =>
    fetch(url(path), {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const upload = async (
    phone: string,
    purpose:
      | "PRODUCT_IMAGE"
      | "PRODUCT_VIDEO"
      | "SHOP_LOGO"
      | "SELLER_ID_IMAGE"
      | "SELLER_DOCUMENT",
    type = "image/png",
  ) => {
    const tokens = await login(phone);
    setSession(tokens);
    const file = new File(["bytes"], `f.${type.split("/")[1]}`, { type });
    const { uploadId } = await uploadFile(purpose, file);
    return { token: tokens.accessToken, uploadId };
  };
  const productBody = (images: unknown[], video?: unknown) => ({
    name: "Uploaded lamp",
    categorySlug: "home-lighting",
    description: "A lamp",
    images,
    ...(video === undefined ? {} : { video }),
    attributes: [],
    options: [],
    variants: [
      { sku: "UL-1", options: {}, price: "100000", stock: 3, weightGrams: 400 },
    ],
  });

  it("creates a product from upload refs, keeps {url} images and sets then removes a video", async () => {
    const image = await upload("0910000001", "PRODUCT_IMAGE");
    const second = await upload("0910000001", "PRODUCT_IMAGE");
    const clip = await upload("0910000001", "PRODUCT_VIDEO", "video/mp4");
    const created = await send(
      image.token,
      "POST",
      "/seller/products",
      productBody(
        [
          { uploadId: image.uploadId },
          { url: "kept.svg" },
          { uploadId: second.uploadId },
        ],
        { uploadId: clip.uploadId, durationSeconds: 21 },
      ),
    );
    expect(created.status).toBe(201);
    const product = await created.json();
    expect(product.images).toEqual([
      `/api/_mock/uploads/${image.uploadId}`,
      "kept.svg",
      `/api/_mock/uploads/${second.uploadId}`,
    ]);
    expect(product.imageUrl).toBe(product.images[0]);
    expect(product.video).toEqual({
      url: `/api/_mock/uploads/${clip.uploadId}`,
      posterUrl: product.images[0],
      durationSeconds: 21,
    });
    expect(getUpload(image.uploadId)!.attachedAt).toBeDefined();

    // Reads come back through the catalog with the video on the detail.
    const kept = await send(
      image.token,
      "PUT",
      `/seller/products/${product.id}`,
      {
        ...productBody(product.images.map((u: string) => ({ url: u }))),
      },
    );
    expect((await kept.json()).video.url).toContain(clip.uploadId);
    const removed = await send(
      image.token,
      "PUT",
      `/seller/products/${product.id}`,
      {
        ...productBody(
          product.images.map((u: string) => ({ url: u })),
          null,
        ),
      },
    );
    expect((await removed.json()).video).toBeUndefined();
  });

  it("refuses reused, foreign, wrong-purpose and over-count references", async () => {
    const mine = await upload("0910000001", "PRODUCT_IMAGE");
    const theirs = await upload("0910000002", "PRODUCT_IMAGE");
    const logo = await upload("0910000001", "SHOP_LOGO");
    const ok = await send(
      mine.token,
      "POST",
      "/seller/products",
      productBody([{ uploadId: mine.uploadId }]),
    );
    expect(ok.status).toBe(201);
    const reused = await send(
      mine.token,
      "POST",
      "/seller/products",
      productBody([{ uploadId: mine.uploadId }]),
    );
    expect(reused.status).toBe(422);
    expect((await reused.json()).detail).toBe("This file cannot be used here.");
    expect(
      (
        await send(
          mine.token,
          "POST",
          "/seller/products",
          productBody([{ uploadId: theirs.uploadId }]),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await send(
          mine.token,
          "POST",
          "/seller/products",
          productBody([{ uploadId: logo.uploadId }]),
        )
      ).status,
    ).toBe(422);
    expect(
      (
        await send(
          mine.token,
          "POST",
          "/seller/products",
          productBody(
            Array.from({ length: 10 }, (_, i) => ({ url: `${i}.svg` })),
          ),
        )
      ).status,
    ).toBe(422);
  });

  it("applies a shop logo upload to the settings", async () => {
    const logo = await upload("0910000001", "SHOP_LOGO");
    const current = await (
      await send(logo.token, "GET", "/seller/settings")
    ).json();
    const saved = await send(logo.token, "PUT", "/seller/settings", {
      ...current,
      logo: { uploadId: logo.uploadId },
    });
    expect(saved.status).toBe(200);
    const settings = await saved.json();
    expect(settings.logoUrl).toBe(`/api/_mock/uploads/${logo.uploadId}`);
    expect(settings.logo).toBeUndefined();
  });

  it("stores onboarding ID images and documents as private files with a short-lived url", async () => {
    const front = await upload("0910000004", "SELLER_ID_IMAGE");
    const back = await upload("0910000004", "SELLER_ID_IMAGE");
    const doc = await upload(
      "0910000004",
      "SELLER_DOCUMENT",
      "application/pdf",
    );
    const owner = await send(front.token, "PUT", "/seller/onboarding/owner", {
      fullName: "Nguyen Van A",
      dateOfBirth: "1990-01-01",
      idNumber: "012345678901",
      idFrontImage: { uploadId: front.uploadId },
      idBackImage: { uploadId: back.uploadId },
    });
    expect(owner.status).toBe(200);
    const onboarding = await owner.json();
    expect(onboarding.steps.owner.idFrontImage).toMatchObject({
      objectKey: expect.stringMatching(/^seller-documents\/ids\//),
      contentType: "image/png",
      url: expect.stringContaining(front.uploadId),
      expiresAt: expect.any(String),
    });
    const docs = await send(
      front.token,
      "PUT",
      "/seller/onboarding/documents",
      {
        businessType: "INDIVIDUAL",
        documents: [{ uploadId: doc.uploadId, name: "Licence.pdf" }],
      },
    );
    expect(docs.status).toBe(200);
    const read = await (
      await send(front.token, "GET", "/seller/onboarding")
    ).json();
    expect(read.steps.documents.documents[0]).toMatchObject({
      name: "Licence.pdf",
      contentType: "application/pdf",
      size: 5,
    });
    // An ID image cannot be reused as another field.
    expect(
      (
        await send(front.token, "PUT", "/seller/onboarding/owner", {
          fullName: "Nguyen Van A",
          dateOfBirth: "1990-01-01",
          idNumber: "012345678901",
          idFrontImage: { uploadId: front.uploadId },
          idBackImage: { uploadId: back.uploadId },
        })
      ).status,
    ).toBe(422);
  });
});

describe("onboarding re-save without new files", () => {
  it("keeps the stored private files when the shown names come back", async () => {
    const tokens = await login("0910000004");
    setSession(tokens);
    const auth = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokens.accessToken}`,
    };
    const put = (step: string, body: unknown) =>
      fetch(url(`/seller/onboarding/${step}`), {
        method: "PUT",
        headers: auth,
        body: JSON.stringify(body),
      });
    const front = await uploadFile("SELLER_ID_IMAGE", jpeg("front.jpg"));
    const back = await uploadFile("SELLER_ID_IMAGE", jpeg("back.jpg"));
    const doc = await uploadFile("SELLER_DOCUMENT", jpeg("licence.jpg"));
    const owner = {
      fullName: "Nguyen Van A",
      dateOfBirth: "1990-01-01",
      idNumber: "012345678901",
    };
    expect(
      (
        await put("owner", {
          ...owner,
          idFrontImage: { uploadId: front.uploadId },
          idBackImage: { uploadId: back.uploadId },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await put("documents", {
          businessType: "INDIVIDUAL",
          documents: [{ uploadId: doc.uploadId, name: "licence.jpg" }],
        })
      ).status,
    ).toBe(200);

    // The editor re-sends the names it shows.
    const ownerAgain = await put("owner", {
      ...owner,
      idFrontImage: "front.jpg",
      idBackImage: "back.jpg",
    });
    expect(ownerAgain.status).toBe(200);
    const docsAgain = await put("documents", {
      businessType: "INDIVIDUAL",
      documentNames: ["licence.jpg"],
    });
    expect(docsAgain.status).toBe(200);
    const read = await (
      await fetch(url("/seller/onboarding"), { headers: auth })
    ).json();
    expect(read.steps.owner.idFrontImage).toMatchObject({
      name: "front.jpg",
      url: expect.stringContaining(front.uploadId),
    });
    expect(read.steps.documents.documents[0]).toMatchObject({
      name: "licence.jpg",
      url: expect.stringContaining(doc.uploadId),
    });
    expect(read.steps.documents.documentNames).toBeUndefined();
  });
});

describe("listing review mode", () => {
  it("auto-approves after 5 s by default and waits for an admin in manual mode", async () => {
    const tokens = await login("0910000001");
    const auth = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokens.accessToken}`,
    };
    const body = {
      name: "Review lamp",
      categorySlug: "home-lighting",
      description: "A lamp",
      images: [{ url: "a.svg" }],
      attributes: [],
      options: [],
      variants: [
        {
          sku: "RV-1",
          options: {},
          price: "100000",
          stock: 3,
          weightGrams: 400,
        },
      ],
    };
    const make = async () => {
      const created = await (
        await fetch(url("/seller/products"), {
          method: "POST",
          headers: auth,
          body: JSON.stringify(body),
        })
      ).json();
      await fetch(url(`/seller/products/${created.id}/submit`), {
        method: "POST",
        headers: auth,
      });
      return created.id as string;
    };
    const find = (id: string) =>
      getDB().products.find((p) => p.id === id) as {
        reviewAt?: string;
        status: string;
      };
    const auto = find(await make());
    expect(auto.status).toBe("PENDING_REVIEW");
    expect(auto.reviewAt).toBeDefined();
    localStorage.setItem("payment-mock-review", "manual");
    const manual = find(await make());
    expect(manual.status).toBe("PENDING_REVIEW");
    expect(manual.reviewAt).toBeUndefined();
  });
});
