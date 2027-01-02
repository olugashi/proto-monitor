# Proto Monitor user guide

This guide describes every option in the app. To install and configure the server, see the [README](../README.md).

The pictures show a demo bakery with three ovens. All the names and data are made up.

- [The screen](#the-screen)
- [Load an ICD](#load-an-icd)
- [Message list](#message-list)
- [Live content](#live-content)
- [ICD structure](#icd-structure)
- [LOG](#log)
- [Filters](#filters)
- [Graph](#graph)
- [Menu](#menu)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)

## The screen

![The main screen, with a number on each area](images/overview.png)

| | Area | Use it to |
| --- | --- | --- |
| 1 | Menu | Load an ICD, change the colors, see the versions |
| 2 | Connection | See whether the browser is connected to the Proto Monitor server |
| 3 | Message list | Find a message and select it |
| 4 | Dividers | Drag them to resize the areas |
| 5 | Graph | See the traffic over time |
| 6 | Graph settings | Choose what the graph shows |
| 7 | LOG | See each received message in a row, with the fields you choose |
| 8 | Inspector | See the content of the selected message, or its definition in the ICD |

The connection has three states: green **Connected**, orange **Connecting…** and red **Disconnected**. It is the connection between the browser and the server. It stays green if only RabbitMQ is not available.

## Load an ICD

The ICD tells the app which messages exist and how to decode them. It is a NuGet package (`.nupkg`).

1. Open the menu and choose **Load ICD…**.
2. Click **Choose .nupkg** and choose the file.
3. Click **Load ICD**.

![The dialog for loading an ICD](images/load-icd.png)

The server checks the package and restarts, and the page reloads by itself. **Loaded ICD** shows the name and version that are in use now.

- The restart clears the received messages, the counters, and your columns, filters and graphs.
- If the package is not valid, the dialog shows the reason and the current ICD stays.
- The ICD is for everyone who uses this server, not only for your browser.
- A package contains code that the server runs. Load only packages that you trust.

## Message list

![The message list, with the menu of a message open](images/message-list.png)

The list shows the messages of the ICD that are sent on their own. Structures that are only part of other messages are not in the list. Received traffic that is not in the ICD is also listed, by its AMQP type or routing key, such as `till.receipt` in the picture.

| Element | Meaning |
| --- | --- |
| Green dot | At least one message was received since the server started |
| Empty dot, gray name | In the ICD, but not received yet |
| `5 / 7` | 5 kinds of message were received, out of 7 in the list |
| **Filter messages…** | Shows only names or packages that contain the text |
| **Live** | Sorts the received messages first, then by name |
| **Name** | Sorts by name |

Click the active sort button again to reverse the order. The list is sorted only when you click, so that rows do not move while you work. New messages are added at the end.

**Click** a message to see it in the inspector. **Right-click** it for more:

- **LOG — open flow tab** opens a LOG of this message.
- **Inspect latest** shows its latest content in the inspector, the same as a click.

## Live content

Select a message, and choose the **Live** tab in the inspector.

![The live content of a message](images/live.png)

The line at the top shows the sequence number, the time and the size of the message. The sequence number is counted by the monitor, separately for each kind of message.

- Click ▾ or ▸ to close or open a part of the message.
- A list or structure with more than 100 items starts closed. Open it to see the first 100, then click **more** for the next ones.
- Every field is shown, also one that has its default value, such as `0` or `false`. Enum values are shown by name.

### Live and Pinned

| Mode | Shows |
| --- | --- |
| **Live** | The latest message. It changes with every message that arrives |
| **Pinned** | One message that does not change |

To pin a message, click its row in the LOG. To follow the traffic again, click **Live**.

![A pinned message](images/pinned.png)

### A message that cannot be decoded

The app shows the reason, and the first bytes of the message in hexadecimal.

![A message that is not in the ICD](images/not-in-icd.png)

## ICD structure

The **ICD Structure** tab shows how the ICD defines the selected message. It also works for a message that was not received yet.

![The structure of a message in the ICD](images/icd-structure.png)

- Each field has its name and type. `repeated` means a list.
- Units and ranges are in brackets, such as `[°C, 0 … 300]`.
- Click a structure to see its fields, or an enum to see its values and their numbers.

## LOG

A LOG shows each received message in a row, with the newest first. To open one, right-click a message in the list and choose **LOG — open flow tab**.

![A LOG with columns and a filter](images/log.png)

| Element | Use |
| --- | --- |
| Tabs | One for each message. The number is how many messages are in the LOG. **×** closes the tab |
| Gear | Choose columns |
| Lines icon | Clear the LOG. New messages continue to appear |
| Filter | Show only some of the messages. See [Filters](#filters) |
| Blue labels | The chosen columns. **×** removes one |
| Row | Click it to pin the message in the inspector |

A new tab starts with up to 200 messages that the server already received. It then keeps the latest 500. Each tab has its own columns and filter.

### Choose columns

Without columns, each row shows the routing key, or the error if the message could not be decoded.

1. Click the gear.
2. Search for a field if the list is long.
3. Select the fields to show.

![Choosing columns](images/columns.png)

The fields come from the received messages, so the list is empty until one arrives. Hold the mouse on a value or a column name to see it in full.

### Choose an element of an array

A field inside an array has a small box with the index, such as `trays[2].weight`. The first element is `0`.

- Type another number and press **Enter**, or use the **up** and **down** keys.
- To show several elements next to each other, select the field, change the index, and select it again.
- To change a column that is already shown, edit the index in its blue label.

If a message has no element at that index, its cell is empty.

## Filters

The LOG and the graph use the same filters. A filter compares fields with values:

```text
temperature > 200 && mode == "OVEN_MODE_BAKE"
```

### Suggestions

Type a part of a field name to get suggestions. Choose one with the **up** and **down** keys, and accept it with **Enter** or **Tab**. **Esc** closes the suggestions. If you type an index, such as `trays[2`, the suggestions keep it.

![Suggestions while typing a filter](images/filter-suggestions.png)

### Operators

| Operator | Meaning | Example |
| --- | --- | --- |
| `==` | Equal | `humidity == 80` |
| `!=` | Not equal | `mode != "OVEN_MODE_OFF"` |
| `>` `>=` | Greater, greater or equal | `temperature >= 180.5` |
| `<` `<=` | Less, less or equal | `setting.top < 150` |
| `~=` | Contains the text. Upper and lower case are the same | `info.oven_id ~= "OVEN"` |
| `&&` | And | `temperature > 200 && humidity < 30` |
| `\|\|` | Or | `temperature > 250 \|\| humidity < 10` |
| `!` | Not | `!(temperature > 50)` |
| `( )` | Group | `(temperature > 250 \|\| humidity < 10) && trays[0].ready == true` |

`&&` is evaluated before `||`. Use parentheses to change this.

### Fields and values

| To compare | Write |
| --- | --- |
| A field in a structure | `setting.top > 200` |
| An element of an array | `trays[2].weight > 500` |
| A number | `42`, `-3.5` |
| Text | `"oven-1"` or `'oven-1'`. The case must match for `==` |
| An enum | Its name: `mode == "OVEN_MODE_BAKE"` |
| A boolean | `trays[2].ready == false` |

Field names are written as in the `.proto` file, and upper and lower case must match. Every condition needs an operator and a value: write `trays[2].ready == true`, not only `trays[2].ready`.

If a message does not have the field, such as an element after the end of an array, `!=` is true for it and the other comparisons are not. The exception is `== false`, which is true.

### Valid or not

The box is green when the filter is valid, and red when it is not. In the LOG, an error message shows what is missing and at which character. Until the filter is valid, the LOG shows all the messages.

![A filter that is not complete](images/filter-error.png)

## Graph

The graph shows how many messages, or bytes, arrived in each interval. It can show several graphs together, each with its own message and filter.

![Three graphs: all the messages, one kind of message, and a filter](images/graph.png)

### Settings for the whole graph

| Setting | Options | Meaning |
| --- | --- | --- |
| **Interval** | 0.5, 1, 2, 5, 10 s | The time that each point or bar covers |
| **Window** | 60, 120, 180, 300, 600 s | How far back the graph goes |
| **X ticks** | Auto, 1 to 300 s | Distance between the vertical lines |
| **Y unit** | Packets/interval, Bytes/interval | Count messages, or add up their sizes |
| **Scale** | Auto, 10 to 10000 | The highest value on the axis. Higher values are cut off at the top |
| **Log scale** | On, off | Shows small and large values together |

The values are for each interval, not for each second. With an interval of 5 s, 10 messages per second appear as 50.

![The same graphs in bytes, on a log scale](images/graph-log-scale.png)

### Add and edit graphs

Click **Add graph** to add a row to the table.

| Column | Use |
| --- | --- |
| Check box | Show or hide the graph |
| **Name** | A name of your choice |
| **Message type** | One message, or **All packets**. Type in the box to search |
| **Filter** | Count only some of the messages. Choose a message type first. See [Filters](#filters) |
| **Color** | Click it to choose a color |
| **Style** | `line`, `bar` or `dots`. Several bar graphs are drawn side by side |
| **×** | Remove the graph |

The same message can be in several graphs with different filters. In the picture, the bars are all the `OvenReading` messages, and the dots are those with `temperature > 200`.

The graph starts when you open the page, and a filter counts messages from the moment that you add it. Earlier messages are not added.

## Menu

![The menu](images/menu.png)

| Option | Use |
| --- | --- |
| **Switch to night mode**, **Switch to day mode** | Change the colors. The browser remembers your choice |
| **Load ICD…** | See the current ICD, or replace it |
| **About** | See the version of the app and of the ICD |

![Night mode](images/night-mode.png)

![The About window](images/about.png)

## Limits

| | |
| --- | --- |
| Messages in a LOG tab | The latest 500 |
| Messages that a new LOG tab starts with | Up to 200 |
| Messages in the memory of the server | The latest 500 of each kind. See `MonitorAnalysis:HistoryBufferSize` in the [README](../README.md#settings) |
| Messages in the graph | The latest 60,000, or 15,000 for graphs with a filter |
| Suggestions for a filter | 12 |

- **Nothing is saved to disk**, except the ICD. A restart of the server clears the messages.
- **Reloading the page** clears your LOG tabs, columns, filters and graphs. Only the day or night mode is kept.
- The app only listens. It cannot send messages or change them.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The list is empty | Load an ICD. See [Load an ICD](#load-an-icd) |
| All the messages are gray | Check the address and the user of RabbitMQ in the settings of the server, and that the system is sending. The green **Connected** does not mean that RabbitMQ is connected |
| The messages stay gray, and RabbitMQ is connected | The exchange must be in the settings of the server, under `Capture:Bindings`, or in the shared JSON file under `Exchanges` |
| A message is not in the list | In proto-icd, choose the kind **Message (sent)**, then publish and export again. A structure is not in the list |
| A message appears by its routing key, with a decode error | The monitor cannot tell which message it is. The sender must set the AMQP property `type` to its name, such as `oven.v1.OvenReading`, or the shared JSON file must have its address under `Messages`. Also check the version of the ICD in **About** |
| The values of a message look wrong | The sender may use another version of the ICD |
| The LOG shows "No messages match." | Check the filter, and that the names of the fields match exactly |
| A graph with a filter stays at zero | Choose a message type, and check that the filter box is green |
| A column is empty | The message has no such field, or the array is shorter than the index |
| "Server did not come back after restart" | The container needs a restart policy, such as `unless-stopped`. Start it again, then reload the page |
