# Writing UI copy

Use this guide only to write, revise or review text people see in the interface. Follow the project’s terminology, brand voice and approved wording. Leave visual design, layout, interactions and tool choices to the team and its design Skills. If the copy conflicts with actual behavior, explain the discrepancy and suggest a correction without changing the approved design.

## Say what happens at this step

Check the page, the user’s permissions, the object in scope and the outcome of the action. Each example depends on the stated conditions.

| Known behavior | Suggested copy | Why |
| --- | --- | --- |
| The draft was saved and remains unpublished | “Draft saved.” | “Published” would imply others can see it |
| An application is awaiting review | “Application submitted. Awaiting review.” | The reviewer still has to decide |
| Deleting the selected files is irreversible | “Delete 3 selected files? You can’t undo this action.” Label the button “Delete files.” | “Confirm” hides the action and its consequences |
| A filter returned no matches and the user can clear it | “No matching records. Try clearing your filters.” | Other records may exist |
| An import request timed out and the user can check its history | “We couldn’t confirm the result. Check your import history.” | A duplicate request could create duplicate records |

Name the field, show a format or example where helpful, and say how to fix invalid input. Distinguish first use, signed-out states, missing permissions and empty search results. Offer only actions available to this user. Describe work in progress and report only confirmed outcomes. State known causes of failure and recommend retrying only when safe.

Name sections after their content, such as “Permissions and access”. Publish a status only with supporting evidence. A documented feature may still await acceptance. For counts and ratios, specify the unit and what is included and excluded.

## Check the text in context

- Compare related actions and states for consistent naming. For risky actions, clarify scope, consequences and any known recovery options. If wording gets cut off, flag it and suggest a shorter version that keeps critical details. No fixed length applies.
- Check every use of a shared translation string. Preserve keys, markup, plural branches and parameter meanings. Keep sequential arguments such as `%s` in order. Named variables like `{fileName}` can move with the sentence. Test with sample values to check objects, quantities and direction.
- Remove internal notes from user-facing text. Leave stack traces in diagnostic tools and retain any error codes or identifiers the user needs to troubleshoot.
