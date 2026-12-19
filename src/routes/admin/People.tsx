import SectionLayout from "@/components/layout/SectionTabs";

/**
 * Everyone BAM deals with. "Everyone" is the searchable list of students and
 * enquiries with their follow-ups; the other tabs manage students, teachers
 * and sign-ins in detail.
 */
const TABS = [
  { to: "/admin/people", label: "Enquiries & contacts", end: true },
  { to: "/admin/people/students", label: "Students" },
  { to: "/admin/people/teachers", label: "Teachers" },
];

export default function PeopleLayout() {
  return <SectionLayout label="People" tabs={TABS} />;
}
