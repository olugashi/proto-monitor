using System.Collections.Generic;
using System.Linq;
using ProtoMonitor.API.Models;
using ProtoMonitor.Component.Proto;
using ProtoMonitor.Component.Stats;
using Microsoft.AspNetCore.Mvc;

namespace ProtoMonitor.API.Controllers
{
    [ApiController]
    [Route("api")]
    public class MonitorController : ControllerBase
    {
        private readonly IProtoTypeRegistry _registry;
        private readonly IIcdSchemaProvider _schema;
        private readonly IMessageStatsService _stats;

        public MonitorController(IProtoTypeRegistry registry, IIcdSchemaProvider schema, IMessageStatsService stats)
        {
            _registry = registry;
            _schema = schema;
            _stats = stats;
        }

        /// <summary>Every message of the ICD that is sent on its own. Structures are not listed.</summary>
        [HttpGet("catalog")]
        public ActionResult<IEnumerable<CatalogEntry>> GetCatalog()
        {
            var entries = _registry.Messages
                .Select(m => new CatalogEntry
                {
                    MsgType = m.Name,
                    Category = m.Category,
                    HasSchema = true
                })
                .OrderBy(e => e.Category)
                .ThenBy(e => e.MsgType)
                .ToList();
            return Ok(entries);
        }

        /// <summary>Server-side about info — the name + version of the ICD package the monitor decodes against.</summary>
        [HttpGet("about")]
        public ActionResult<AboutInfo> GetAbout() =>
            Ok(new AboutInfo { IcdName = _registry.IcdName, IcdVersion = _registry.IcdVersion });

        /// <summary>The ICD structure tree for a message type (left-panel expand).</summary>
        [HttpGet("schema/{msgType}")]
        public ActionResult<IcdSchemaNode> GetSchema(string msgType)
        {
            var node = _schema.GetSchema(msgType);
            return node == null ? NotFound() : Ok(node);
        }

        /// <summary>Live per-type statistics for the left-panel list (counts + rate + last seen).</summary>
        [HttpGet("stats")]
        public ActionResult<IEnumerable<TypeStat>> GetStats() => Ok(_stats.GetStats());

        /// <summary>The most recent decoded message of a type (center-top viewer, Live mode).</summary>
        [HttpGet("messages/{msgType}/latest")]
        public ActionResult<MessageEnvelope> GetLatest(string msgType)
        {
            var latest = _stats.GetLatest(msgType);
            return latest == null ? NotFound() : Ok(latest);
        }

        /// <summary>Recent message history for a type (the LOG tab flow). Newest-last.</summary>
        [HttpGet("messages/{msgType}/history")]
        public ActionResult<IEnumerable<MessageEnvelope>> GetHistory(string msgType, [FromQuery] int take = 200)
        {
            return Ok(_stats.GetHistory(msgType, take));
        }
    }
}
