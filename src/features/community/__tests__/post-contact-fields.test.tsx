import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { PostContactFields } from "@/features/community/create-post/post-contact-fields";
import {
  createInitialOrganizerDraft,
  type OrganizerContactsDraft,
} from "@/features/community/create-post/create-post-organizers";

jest.mock("@/tw", () => jest.requireActual("react-native"));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

const REMOVE_SELF = "Remove your number from the event";

function Harness({
  extras = [],
  live = false,
  isEditing = true,
}: {
  extras?: OrganizerContactsDraft["extras"];
  live?: boolean;
  isEditing?: boolean;
}) {
  const [contacts, setContacts] = useState({
    ...createInitialOrganizerDraft(),
    extras,
  });
  return (
    <PostContactFields
      contacts={contacts}
      authorName="Sam Rivera"
      authorPhoneE164="+5491123456789"
      authorPhoneVerified
      onChange={setContacts}
      isEditing={isEditing}
      keepOneConfirmed={live}
    />
  );
}

const saved = (confirmed: boolean) => [
  {
    key: "a",
    phoneText: "",
    name: "",
    saved: { phoneE164: "+5491155550001", confirmed },
  },
];

describe("PostContactFields when creating", () => {
  it("offers a working switch for the author, even when it is the only number", () => {
    render(<Harness isEditing={false} />);
    const toggle = screen.getByLabelText(
      "Include my WhatsApp number on the event",
    );
    expect(toggle.props.value).toBe(true);
    fireEvent(toggle, "valueChange", false);
    expect(
      screen.getByLabelText("Include my WhatsApp number on the event").props
        .value,
    ).toBe(false);
    expect(screen.queryByText("Add my number")).toBeNull();
  });

  it("always lets the author remove other organizers", () => {
    render(
      <Harness
        isEditing={false}
        extras={[{ key: "a", phoneText: "11 5555-0001", name: "" }]}
      />,
    );
    fireEvent(
      screen.getByLabelText("Include my WhatsApp number on the event"),
      "valueChange",
      false,
    );
    expect(screen.getByLabelText("Remove organizer")).toBeTruthy();
    expect(screen.queryByText(/needs at least one number/)).toBeNull();
  });
});

describe("PostContactFields when editing", () => {
  it("shows the creator by name, with no dead control when theirs is the only number", () => {
    render(<Harness live />);
    expect(screen.getByText("Sam Rivera")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByLabelText(REMOVE_SELF)).toBeNull();
    expect(screen.getByText(/needs one verified number/)).toBeTruthy();
  });

  it("lets the creator remove their number and add it back", () => {
    render(<Harness live extras={saved(true)} />);
    fireEvent.press(screen.getByLabelText(REMOVE_SELF));
    expect(screen.queryByText("Sam Rivera")).toBeNull();
    fireEvent.press(screen.getByText("Add my number"));
    expect(screen.getByText("Sam Rivera")).toBeTruthy();
  });

  it("keeps the creator while the other number is still pending on a live event", () => {
    render(<Harness live extras={saved(false)} />);
    expect(screen.queryByLabelText(REMOVE_SELF)).toBeNull();
    expect(screen.getByLabelText("Remove organizer")).toBeTruthy();
  });
});
