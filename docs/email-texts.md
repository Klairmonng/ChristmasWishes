# Email texts and placeholders

You can change what donors read in each email: in the Sheet in the **Messages** tab, and in the Cloudflare
version on the admin page under **Email texts**. The greeting with the donor's name, the buttons, the links,
the sign-off and the footer are added to every email automatically, so the links always work.

Words in curly brackets, such as `{child}`, are placeholders. When an email is sent, each placeholder is
replaced with the details of that donor and child, in the email's language.

- Type the placeholder with its curly brackets, exactly as in the table, for example `{child}`. Capital letters
  matter, and there are no spaces inside: `{Child}` and `{ child }` are sent as typed.
- Placeholders work in the subject and in the text, as often as you need.
- A placeholder the system does not know is sent exactly as typed. The admin page warns you about it.
- A blank line starts a new paragraph.

For example, `Подаръкът за {child} ({age} г.) трябва да е готов до {deadline}.` is sent as
"Подаръкът за Мария (7 г.) трябва да е готов до 15 декември."

| Placeholder | Becomes | Example | Good to know |
|---|---|---|---|
| `{name}` | The donor's name, as they typed it | Иван Петров | The greeting at the top already has it. |
| `{child}` | The child's first name | Мария | English emails use the Latin spelling: Mariya. |
| `{age}` | The child's age, as a number | 7 | Add the word yourself: `на {age} години`. |
| `{wish}` | The child's wish, in the email's language | LEGO комплект | Without a Macedonian or English wish, the Bulgarian one is used. |
| `{code}` | The child's code, which donors write on the package | CW-001 | The built-in texts show it only once the gift is confirmed. |
| `{deadline}` | The gift deadline from Settings | 15 декември | `{handoff}` already contains it. |
| `{confirmBy}` | Until when the donor must press the link in the email | 2 декември, 10:00 | Use it only in the email that asks to confirm the email address (`reserved`). |
| `{handoff}` | One sentence on what the donor does next: pickup, drop-off or courier | Наш доброволец ще ви се обади, за да уговорите кога да вземе подаръка. Моля, подгответе го до 15 декември. | Changes with the way the donor gives the gift. |
| `{budget}` | Your budget hint, then "new toys and items only" | Ориентировъчна стойност на подаръка: €20–30. Моля, само нови играчки и вещи. | With the budget hint switched off, only the second sentence. |
| `{dropoff}` | The drop-off place from Settings | Благоевград, пл. „Македония“ 1 | Empty when no drop-off place is set. |
| `{tracking}` | The courier tracking number the donor entered | 1234567890 | Use it only in the email about the tracking number (`shipped`). |
| `{organizerEmail}` | The public contact email from Settings | contact@example.org | The footer already shows it. |

The admin page in the Cloudflare version shows the same table, with examples taken from your own Settings.
