import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ APP_ENV: "production" }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

const { EnvironmentBadge } = await import("./environment-badge");

describe("EnvironmentBadge", () => {
  afterEach(() => {
    env.APP_ENV = "production";
  });

  it("marks the test site", async () => {
    env.APP_ENV = "staging";
    render(await EnvironmentBadge());
    expect(screen.getByText("testEnvironment")).toBeInTheDocument();
  });

  it("shows nothing in production", async () => {
    expect(await EnvironmentBadge()).toBeNull();
  });
});
